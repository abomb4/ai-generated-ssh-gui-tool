// 会话标签切片：标签、激活项与后端会话标识的映射。
// Ref: TASK-0006 / DD-0001 4.3.1「状态切片」、4.3.2「标签条」、API-066、API-067
//
// 标签只在三种情况下销毁：用户关闭、关闭窗口、`exit=remote-normal`；
// 异常断开只更新提示，标签与缓冲保留。切换标签不销毁会话——视图常驻挂载，
// 只切显隐，否则每次切换都会重连。

import { create } from 'zustand';

import { onSessionExit, onSessionState } from '../ipc/session';
import type { SessionExit, SessionPhase } from '../ipc/session';

/** 一个标签。 */
export interface SessionTab {
  /** 标签本地键，与后端会话标识解耦：会话标识要等 `session_open` 返回 */
  readonly key: string;
  /** 来源连接标识 */
  readonly connId: string;
  /** 标签标题（连接名） */
  readonly title: string;
  /** 窗口内创建序号，从 1 起，展示为两位数字 */
  readonly ordinal: number;
  /** 后端会话标识；建立中为 null */
  readonly sessionId: string | null;
  /** 重连时上一会话的标识；有值时视图走 `session_reconnect` */
  readonly reconnectFrom: string | null;
  /** 重连代数，用于重建视图 */
  readonly generation: number;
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
  readonly reconnect: (key: string) => void;
  readonly fail: (key: string, notice: string) => void;
}

let nextKey = 1;
let nextOrdinal = 1;

/** 标签展示名：两位序号 + 连接名。 */
export function tabLabel(tab: Pick<SessionTab, 'ordinal' | 'title'>): string {
  return `${String(tab.ordinal).padStart(2, '0')} ${tab.title}`;
}

export const useSessionsStore = create<SessionsState>((set) => ({
  tabs: [],
  activeKey: null,

  open: (connId, title) => {
    const key = `tab-${nextKey}`;
    const ordinal = nextOrdinal;
    nextKey += 1;
    nextOrdinal += 1;
    set((state) => ({
      tabs: [
        ...state.tabs,
        {
          key,
          connId,
          title,
          ordinal,
          sessionId: null,
          reconnectFrom: null,
          generation: 0,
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
      tabs: state.tabs.map((tab) =>
        tab.key === key ? { ...tab, sessionId, reconnectFrom: null } : tab,
      ),
    }));
  },

  reconnect: (key) => {
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.key === key
          ? {
              ...tab,
              reconnectFrom: tab.sessionId,
              sessionId: null,
              generation: tab.generation + 1,
              phase: 'resolving',
              exit: null,
              notice: null,
            }
          : tab,
      ),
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
