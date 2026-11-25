// 终端视图：通道消费、输入、尺寸与断线提示。
// Ref: TASK-0006 / FR-014、FR-015、FR-018、FR-033、FR-046、DD-0001 4.3.3
//
// 一个标签只创建一次 xterm；重连在同一个实例上换会话，历史输出因此保留（FR-015）。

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
} from '../../ipc/gateway';
import type { SessionPhase } from '../../types/generated/SessionPhase';
import { useSessionsStore } from '../../stores/sessions';
import { t } from '../../locales';
import { AckTracker } from './ack';
import { copyText, pasteText } from './clipboard';
import { parseFrames } from './frame';
import { createTerminal } from './instance';
import type { TerminalBundle } from './instance';
import { isMiddleClick, shouldCopySelection } from './keys';

/** 尺寸去抖间隔。 */
const RESIZE_DEBOUNCE_MS = 80;

interface TerminalViewProps {
  readonly tabKey: string;
  readonly connId: string;
  /** 是否为当前激活标签；非激活时视图常驻但不显示 */
  readonly active: boolean;
  /** 重连计数器；每次自增触发在同一终端上重建会话 */
  readonly reconnectTick: number;
}

export function TerminalView({
  tabKey,
  connId,
  active,
  reconnectTick,
}: TerminalViewProps): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bundleRef = useRef<TerminalBundle | null>(null);
  const reconnectRef = useRef<(() => void) | null>(null);
  const [phase, setPhase] = useState<SessionPhase>('resolving');
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const reconnect = useSessionsStore((state) => state.reconnect);
  const closeTab = useSessionsStore((state) => state.close);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const bundle = createTerminal(host);
    bundleRef.current = bundle;
    let tracker = new AckTracker();
    let rest: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
    let sessionId: string | null = null;
    let disposed = false;
    let ackFrame: number | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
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

    const bindChannel = (): Channel<number[]> => {
      const channel = new Channel<number[]>();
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
      return channel;
    };

    const startSession = async (reconnectSession: boolean): Promise<void> => {
      const previous = reconnectSession ? sessionId : null;
      // 新会话序号与字节数从头计，必须换一份账本与半帧缓冲。
      tracker = new AckTracker();
      rest = new Uint8Array(0);
      const channel = bindChannel();

      try {
        const cols = Math.max(1, bundle.terminal.cols);
        const rows = Math.max(1, bundle.terminal.rows);
        let opened: string;
        if (previous === null) {
          opened = await sessionOpen(connId, cols, rows, channel);
        } else {
          try {
            opened = await sessionReconnect(previous, cols, rows, channel);
          } catch (error: unknown) {
            // 旧条目可能已被清理，退回新建，标签不卡死。
            console.warn('[term] 重连失败，改为新建会话', error);
            opened = await sessionOpen(connId, cols, rows, channel);
          }
        }
        if (disposed) {
          void sessionClose(opened);
          return;
        }
        sessionId = opened;
        setPhase('resolving');
        setNotice(null);
        useSessionsStore.getState().attach(tabKey, opened);
      } catch (error: unknown) {
        setPhase('failed');
        setNotice(describeError(error, t));
        useSessionsStore.getState().fail(tabKey, describeError(error, t));
      }
    };

    reconnectRef.current = () => {
      void startSession(true);
    };

    bundle.terminal.attachCustomKeyEventHandler((event) => {
      const selection = bundle.terminal.getSelection();
      if (!shouldCopySelection(event, selection)) {
        return true;
      }
      void copyText(selection)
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
      await startSession(false);
    })();

    return () => {
      disposed = true;
      reconnectRef.current = null;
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
  }, [connId, tabKey]);

  useEffect(() => {
    if (reconnectTick === 0) {
      return;
    }
    reconnectRef.current?.();
  }, [reconnectTick]);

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

  useEffect(() => {
    if (menu === null) {
      return;
    }
    const dismiss = (): void => {
      setMenu(null);
    };
    window.addEventListener('click', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('click', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [menu]);

  const copySelection = (): void => {
    const terminal = bundleRef.current?.terminal;
    if (terminal === undefined) {
      return;
    }
    const selection = terminal.getSelection();
    if (selection === '') {
      return;
    }
    void copyText(selection)
      .then(() => {
        terminal.clearSelection();
      })
      .catch((error: unknown) => {
        console.warn('[term] 复制选区失败', error);
      });
  };

  const pasteClipboard = (): void => {
    const terminal = bundleRef.current?.terminal;
    if (terminal === undefined) {
      return;
    }
    void pasteText()
      .then((text) => {
        if (text !== '') {
          terminal.paste(text);
        }
      })
      .catch((error: unknown) => {
        console.warn('[term] 读取剪贴板失败', error);
      });
  };

  const disconnected = phase === 'failed' || phase === 'closed';

  return (
    <div className="term-host">
      {disconnected ? (
        <div className="term-banner" role="status">
          <span className="term-banner-text">
            {phase === 'failed' ? t('session.failed') : t('session.closed')}
            {notice === null ? '' : `：${notice}`}
          </span>
          <button type="button" className="term-link" onClick={() => reconnect(tabKey)}>
            {t('session.banner.reconnect')}
          </button>
          <button type="button" className="term-link" onClick={() => closeTab(tabKey)}>
            {t('session.banner.close')}
          </button>
        </div>
      ) : null}
      <div
        className="term-surface"
        ref={hostRef}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY });
        }}
        onMouseDown={(event) => {
          if (!isMiddleClick(event)) {
            return;
          }
          event.preventDefault();
          pasteClipboard();
        }}
      />
      {menu === null ? null : (
        <div className="tab-menu" style={{ left: menu.x, top: menu.y }} role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              copySelection();
              setMenu(null);
            }}
          >
            {t('term.menu.copy')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              pasteClipboard();
              setMenu(null);
            }}
          >
            {t('term.menu.paste')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              bundleRef.current?.terminal.selectAll();
              setMenu(null);
            }}
          >
            {t('term.menu.selectAll')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              bundleRef.current?.terminal.clear();
              setMenu(null);
            }}
          >
            {t('term.menu.clear')}
          </button>
        </div>
      )}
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
