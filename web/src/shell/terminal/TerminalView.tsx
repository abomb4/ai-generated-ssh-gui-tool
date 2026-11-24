// 终端视图：通道消费、输入、尺寸与四态覆盖层。
// Ref: TASK-0006 / DD-0001 4.3.3
//
// 装配：xterm + fit/search/unicode11；输出按帧解析后写入，写完在动画帧里发累计 ack；
// 输入直发 `term_input`；尺寸变化 80ms 去抖后 `session_resize`。

import { Channel } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';

import { describeError } from '../../ipc/errors';
import {
  onSessionExit,
  onSessionState,
  sessionClose,
  sessionOpen,
  sessionReconnect,
  sessionResize,
  termAck,
  termInput,
} from '../../ipc/session';
import type { SessionPhase } from '../../ipc/session';
import { useSessionsStore } from '../../stores/sessions';
import { t } from '../../locales';
import { AckTracker } from './ack';
import { parseFrames } from './frame';
import { createTerminal } from './instance';
import type { TerminalBundle } from './instance';
import { shouldCopySelection } from './keys';

/** 尺寸去抖间隔。 */
const RESIZE_DEBOUNCE_MS = 80;

interface TerminalViewProps {
  readonly tabKey: string;
  readonly connId: string;
  /** 是否为当前激活标签；非激活时视图常驻但不显示 */
  readonly active: boolean;
  /** 重连来源会话标识；有值时走 `session_reconnect` */
  readonly reconnectFrom: string | null;
}

export function TerminalView({
  tabKey,
  connId,
  active,
  reconnectFrom,
}: TerminalViewProps): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bundleRef = useRef<TerminalBundle | null>(null);
  const [phase, setPhase] = useState<SessionPhase>('resolving');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const bundle = createTerminal(host);
    bundleRef.current = bundle;
    const tracker = new AckTracker();
    const channel = new Channel<number[]>();
    let sessionId: string | null = null;
    let rest: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
    let ackFrame: number | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let stopState: (() => void) | null = null;
    let stopExit: (() => void) | null = null;

    const scheduleAck = (): void => {
      if (ackFrame !== null || sessionId === null) {
        return;
      }
      ackFrame = requestAnimationFrame(() => {
        ackFrame = null;
        const point = tracker.take();
        if (point === null || sessionId === null) {
          return;
        }
        void termAck(sessionId, point.seq, point.bytes).catch(() => {
          // ack 失败不阻断消费，后端超时后会停读
        });
      });
    };

    channel.onmessage = (message: number[]) => {
      const chunk = new Uint8Array(message);
      const merged = new Uint8Array(rest.byteLength + chunk.byteLength);
      merged.set(rest);
      merged.set(chunk, rest.byteLength);

      const parsed = parseFrames(merged);
      rest = parsed.rest;
      for (const frame of parsed.frames) {
        const size = frame.payload.byteLength;
        tracker.enqueue(frame.seq, size);
        bundle.terminal.write(frame.payload, () => {
          tracker.written(frame.seq, size);
          scheduleAck();
        });
      }
      if (parsed.dropped > 0) {
        console.warn(`[term] 丢弃 ${parsed.dropped} 个异常帧`);
      }
    };

    bundle.terminal.attachCustomKeyEventHandler((event) => {
      const selection = bundle.terminal.getSelection();
      if (!shouldCopySelection(event, selection)) {
        return true;
      }
      void navigator.clipboard
        .writeText(selection)
        .then(() => {
          bundle.terminal.clearSelection();
        })
        .catch((error: unknown) => {
          console.warn('[term] 复制选区失败', error);
        });
      return false;
    });

    const inputDisposable = bundle.terminal.onData((data) => {
      if (sessionId === null) {
        return;
      }
      const bytes = Array.from(new TextEncoder().encode(data));
      void termInput(sessionId, bytes).catch((error: unknown) => {
        setNotice(describeError(error, t));
      });
    });

    const observer = new ResizeObserver(() => {
      // 标签切到后台时容器为 0 尺寸，此时把 1×1 下发给远端会打断 shell 换行
      if (host.offsetWidth === 0 || host.offsetHeight === 0) {
        return;
      }
      if (resizeTimer !== null) {
        clearTimeout(resizeTimer);
      }
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        bundle.fit.fit();
        if (sessionId === null) {
          return;
        }
        const cols = Math.max(1, bundle.terminal.cols);
        const rows = Math.max(1, bundle.terminal.rows);
        void sessionResize(sessionId, cols, rows).catch(() => {
          // 尺寸下发失败不阻断输入输出，下次变化会重试
        });
      }, RESIZE_DEBOUNCE_MS);
    });
    observer.observe(host);

    void (async () => {
      stopState = await onSessionState((event) => {
        if (event.session_id !== sessionId) {
          return;
        }
        setPhase(event.phase);
        if (event.error !== null) {
          setNotice(event.error.message);
        }
      });
      stopExit = await onSessionExit((event) => {
        if (event.session_id !== sessionId) {
          return;
        }
        setNotice(event.reason === '' ? null : event.reason);
      });

      try {
        const cols = Math.max(1, bundle.terminal.cols);
        const rows = Math.max(1, bundle.terminal.rows);
        const opened =
          reconnectFrom === null
            ? await sessionOpen(connId, cols, rows, channel)
            : await sessionReconnect(reconnectFrom, cols, rows, channel);
        if (disposed) {
          void sessionClose(opened);
          return;
        }
        sessionId = opened;
        useSessionsStore.getState().attach(tabKey, opened);
      } catch (error: unknown) {
        setPhase('failed');
        setNotice(describeError(error, t));
        useSessionsStore.getState().fail(tabKey, describeError(error, t));
      }
    })();

    return () => {
      disposed = true;
      if (ackFrame !== null) {
        cancelAnimationFrame(ackFrame);
      }
      if (resizeTimer !== null) {
        clearTimeout(resizeTimer);
      }
      observer.disconnect();
      inputDisposable.dispose();
      stopState?.();
      stopExit?.();
      if (sessionId !== null) {
        void sessionClose(sessionId);
      }
      bundle.dispose();
      bundleRef.current = null;
    };
    // 一个标签固定对应一条连接；重连由标签右键菜单改 generation 重挂视图。
  }, [connId, reconnectFrom, tabKey]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const bundle = bundleRef.current;
    if (bundle === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      bundle.fit.fit();
      bundle.terminal.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [active]);

  const overlay = phase === 'failed' || phase === 'closed';

  return (
    <div className="term-host">
      <div className="term-surface" ref={hostRef} />
      {overlay ? (
        <div className="term-overlay" role="status">
          <p className="term-overlay-title">
            {phase === 'failed' ? t('session.failed') : t('session.closed')}
          </p>
          {notice === null ? null : <p className="term-overlay-text">{notice}</p>}
          <p className="term-overlay-hint">{t('session.reconnectHint')}</p>
        </div>
      ) : null}
      <span className="term-status">{phaseLabel(phase)}</span>
    </div>
  );
}

function phaseLabel(phase: SessionPhase): string {
  switch (phase) {
    case 'resolving':
    case 'tcp':
    case 'handshake':
    case 'auth':
    case 'pty':
      return t('session.connecting');
    case 'ready':
      return t('session.connected');
    case 'closing':
    case 'closed':
      return t('session.disconnected');
    case 'failed':
      return t('session.failed');
    default:
      return '';
  }
}
