// 会话标签切片：标签、激活项与后端会话标识的映射。
// Ref: TASK-0006 / DD-0001 4.3.1「状态切片」、API-066、API-067
//
// 标签只在三种情况下销毁：用户关闭、关闭窗口、`exit=remote-normal`；
// 异常断开只更新提示，标签与缓冲保留。

import { create } from 'zustand';

import { onSessionExit, onSessionState } from '../ipc/session';
import type { SessionExit, SessionPhase } from '../ipc/session';

/** 一个标签。 */
export interface SessionTab {
  /** 标签本地键，与后端会话标识解耦：会话标识要等 `session_open` 返回 */
  readonly key: string;
  /** 来源连接标识 */
  readonly connId: string;
  /** 标签标题 */
  readonly title: string;
  /** 后端会话标识；建立中为 null */
  readonly sessionId: string | null;
  /** 最近一次相位 */
  readonly phase: SessionPhase;
  /** 结束类型；未结束为 null */
  readonly exit: SessionExit | null;
  /** 失败原因或结束说明 */
  readonly notice: string | null;
}

interface SessionsState {
  readonly tabs: SessionTab[];
  readonly activeKey: string | null;
  readonly open: (connId: string, title: string) => string;
  readonly close: (key: string) => void;
  readonly activate: (key: string) => void;
  readonly attach: (key: string, sessionId: string) => void;
  readonly fail: (key: string, notice: string) => void;
}

let nextKey = 1;

export const useSessionsStore = create<SessionsState>((set) => ({
  tabs: [],
  activeKey: null,

  open: (connId, title) => {
    const key = `tab-${nextKey}`;
    nextKey += 1;
    set((state) => ({
      tabs: [
        ...state.tabs,
        {
          key,
          connId,
          title,
          sessionId: null,
          phase: 'resolving',
          exit: null,
          notice: null,
        },
      ],
      activeKey: key,
    }));
    return key;
  },

  close: (key) => {
    set((state) => {
      const tabs = state.tabs.filter((tab) => tab.key !== key);
      return {
        tabs,
        activeKey: state.activeKey === key ? (tabs.at(-1)?.key ?? null) : state.activeKey,
      };
    });
  },

  activate: (key) => {
    set({ activeKey: key });
  },

  attach: (key, sessionId) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, sessionId } : tab)),
    }));
  },

  fail: (key, notice) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, notice } : tab)),
    }));
  },
}));

/** 订阅后端会话事件；返回取消订阅函数。 */
export async function initSessionEvents(): Promise<() => void> {
  const stopState = await onSessionState((event) => {
    useSessionsStore.setState((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.sessionId === event.session_id
          ? {
              ...tab,
              phase: event.phase,
              exit: event.exit,
              notice: event.error?.message ?? tab.notice,
            }
          : tab,
      ),
    }));
  });

  const stopExit = await onSessionExit((event) => {
    useSessionsStore.setState((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.sessionId === event.session_id
          ? {
              ...tab,
              exit: event.exit,
              notice: event.reason === '' ? tab.notice : event.reason,
            }
          : tab,
      ),
    }));
  });

  return () => {
    stopState();
    stopExit();
  };
}
