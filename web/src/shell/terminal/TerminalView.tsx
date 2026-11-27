// 终端视图：通道消费、输入、尺寸、查找与断线提示。
// Ref: TASK-0006 / FR-014、FR-015、FR-018、FR-033、FR-046、DD-0001 4.3.3
// Ref: TASK-0016 / FR-043；TASK-0018 / FR-034、FR-038
//
// 一个标签只创建一次 xterm；重连在同一个实例上换会话，历史输出因此保留（FR-015）。
// 对外的动作入口登记到 `controllers.ts`，菜单栏与右键菜单据此执行终端类动作。

import { Channel } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';

import { buildTerminalContextModel, contextMenuEntries } from '../../actions/context';
import { describeError } from '../../ipc/errors';
import {
  sessionClose,
  sessionOpen,
  sessionReconnect,
  sessionResize,
  termAck,
  termInput,
} from '../../ipc/gateway';
import type { SessionPhase } from '../../types/generated/SessionPhase';
import { useLayoutStore } from '../../stores/layout';
import { sessionEventsReady, useSessionsStore } from '../../stores/sessions';
import { t } from '../../locales';
import { AckTracker } from './ack';
import { copyText, pasteText } from './clipboard';
import { FindBar } from './FindBar';
import { parseFrames } from './frame';
import { createTerminal } from './instance';
import type { TerminalBundle } from './instance';
import { isMiddleClick, shouldCopySelection } from './keys';
import { buildSearchOptions, isFindChord, readFindColors } from './search';
import { registerTerminalController } from './controllers';
import { useMenuStore } from '../menu/menu';

/** 尺寸去抖间隔。 */
const RESIZE_DEBOUNCE_MS = 80;

/** 无命中时的序号与总数。 */
const EMPTY_FIND_RESULT = { index: 0, count: 0 } as const;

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
  // 相位与提示只有一个来源：store 的标签切片（事件在 store 里统一归属与回放）
  const tab = useSessionsStore((state) => state.tabs.find((item) => item.key === tabKey));
  const phase = tab?.phase ?? 'resolving';
  const notice = tab?.notice ?? null;
  const reconnect = useSessionsStore((state) => state.reconnect);
  const closeTab = useLayoutStore((state) => state.closeTab);
  const openMenu = useMenuStore((state) => state.openMenu);
  // 通道回调只创建一次，可见性用 ref 读，避免把 active 放进 effect 依赖重建终端
  const activeRef = useRef(active);
  // 按键处理同样只注册一次，查找的启用条件用 ref 读当前相位
  const readyRef = useRef(phase === 'ready');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCase, setFindCase] = useState(false);
  const [findFocusTick, setFindFocusTick] = useState(0);
  const [findResult, setFindResult] = useState<{ index: number; count: number }>(EMPTY_FIND_RESULT);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    readyRef.current = phase === 'ready';
  }, [phase]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const bundle = createTerminal(host);
    bundleRef.current = bundle;
    // 查找结果由插件回传：序号用于「第几个/共几个」，无需自己数命中
    const resultsDisposable = bundle.search.onDidChangeResults((event) => {
      setFindResult({ index: event.resultIndex, count: event.resultCount });
    });
    let tracker = new AckTracker();
    let rest: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
    let sessionId: string | null = null;
    let disposed = false;
    let ackFrame: number | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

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
        // 非激活标签收到输出：在状态点叠加活动圆点，切入即清除（FR-012）
        if (!activeRef.current) {
          useLayoutStore.getState().noteActivity(tabKey);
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
        // 等全局订阅就绪：否则最早的状态／结束事件没有接收方，连暂存都做不到
        await sessionEventsReady();
        if (disposed) {
          return;
        }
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
        // attach 会把相位复位并回放「标识落表前」到达的事件
        useSessionsStore.getState().attach(tabKey, opened);
      } catch (error: unknown) {
        useSessionsStore.getState().fail(tabKey, describeError(error, t));
      }
    };

    reconnectRef.current = () => {
      void startSession(true);
    };

    bundle.terminal.attachCustomKeyEventHandler((event) => {
      // 组合键解析器尚未落地（PU-014），查找与复制在这里临时直判；
      // 解析器落地后应迁到注册表的默认键位，本处只保留 xterm 需要的拦截语义。
      if (readyRef.current && isFindChord(event)) {
        setFindOpen(true);
        setFindFocusTick((tick) => tick + 1);
        return false;
      }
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
        useSessionsStore.getState().note(tabKey, describeError(error, t));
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

    void startSession(false);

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
      resultsDisposable.dispose();
      inputDisposable.dispose();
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

  // 查找：输入、大小写变化与开关都走同一条路径；关闭时清掉高亮，避免残留
  useEffect(() => {
    const bundle = bundleRef.current;
    if (bundle === null) {
      return;
    }
    if (!findOpen || findQuery === '') {
      bundle.search.clearDecorations();
      setFindResult(EMPTY_FIND_RESULT);
      return;
    }
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const colors = readFindColors(getComputedStyle(host));
    bundle.search.findNext(findQuery, buildSearchOptions(findCase, colors));
  }, [findOpen, findQuery, findCase]);

  // 会话离开就绪态时收起查找条：设计上查找只在 ready 可用
  useEffect(() => {
    if (phase === 'ready') {
      return;
    }
    setFindOpen(false);
    setFindQuery('');
    setFindResult(EMPTY_FIND_RESULT);
  }, [phase]);

  const closeFind = (): void => {
    setFindOpen(false);
    setFindQuery('');
    setFindResult(EMPTY_FIND_RESULT);
    bundleRef.current?.terminal.focus();
  };

  const moveFind = (backward: boolean): void => {
    const bundle = bundleRef.current;
    const host = hostRef.current;
    if (bundle === null || host === null || findQuery === '') {
      return;
    }
    const options = buildSearchOptions(findCase, readFindColors(getComputedStyle(host)));
    if (backward) {
      bundle.search.findPrevious(findQuery, options);
      return;
    }
    bundle.search.findNext(findQuery, options);
  };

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

  // 动作层通过登记表执行复制、粘贴、全选、清屏与查找；控制器只读 ref 与 setState
  useEffect(() => {
    return registerTerminalController(tabKey, {
      copySelection: copySelection,
      paste: pasteClipboard,
      selectAll: () => {
        bundleRef.current?.terminal.selectAll();
      },
      clear: () => {
        bundleRef.current?.terminal.clear();
      },
      openFind: () => {
        setFindOpen(true);
        setFindFocusTick((tick) => tick + 1);
      },
      hasSelection: () => {
        const terminal = bundleRef.current?.terminal;
        if (terminal === undefined) {
          return false;
        }
        return terminal.getSelection() !== '';
      },
    });
  }, [tabKey]);

  const disconnected = phase === 'failed' || phase === 'closed';
  const ready = phase === 'ready';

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
      {findOpen && ready ? (
        <FindBar
          query={findQuery}
          caseSensitive={findCase}
          index={findResult.index}
          count={findResult.count}
          focusTick={findFocusTick}
          onQueryChange={setFindQuery}
          onToggleCase={() => {
            setFindCase(!findCase);
          }}
          onPrevious={() => {
            moveFind(true);
          }}
          onNext={() => {
            moveFind(false);
          }}
          onClose={closeFind}
        />
      ) : null}
      <div
        className="term-surface"
        ref={hostRef}
        onContextMenu={(event) => {
          event.preventDefault();
          const model = buildTerminalContextModel();
          openMenu(event.clientX, event.clientY, contextMenuEntries(model), { tabKey: tabKey });
        }}
        onMouseDown={(event) => {
          if (!isMiddleClick(event)) {
            return;
          }
          event.preventDefault();
          pasteClipboard();
        }}
      />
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
