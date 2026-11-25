// 会话标签切片：标签、激活项与后端会话标识的映射。
// Ref: TASK-0006 / FR-012、FR-014、FR-015、DD-0001 4.3.1「状态切片」、4.3.2「标签条」、API-066、API-067
//
// 标签只在三种情况下销毁：用户关闭、关闭窗口、`exit=remote-normal`；
// 异常断开只更新提示，标签与缓冲保留。切换标签不销毁会话——视图常驻挂载，
// 只切显隐，否则每次切换都会重连。
//
// 会话事件只有一个订阅点（本文件）。会话标识要等 `session_open` 返回才拿得到，
// 在那之前到达的事件先按会话标识暂存，`attach` 时按到达顺序回放；否则本标签的
// 首个 `failed`／`session:exit` 会被「标识不匹配」误判成别人的事件丢掉。

import { create } from 'zustand';

import { onSessionExit, onSessionState } from '../ipc/gateway';
import type { SessionExitPayload, SessionStateEvent } from '../ipc/gateway';
import type { SessionExit } from '../types/generated/SessionExit';
import type { SessionPhase } from '../types/generated/SessionPhase';

/** 允许暂存的未归属会话数上限；超出时丢最早的那个会话。 */
const MAX_PENDING_SESSIONS = 16;

/** 单个会话暂存的事件上限；超出时丢最早的，保留最新状态。 */
const MAX_PENDING_EVENTS = 64;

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
  /** 重连计数器；自增时终端在同一实例上重建会话，历史输出保留 */
  readonly reconnectTick: number;
  /** 最近一次相位 */
  readonly phase: SessionPhase;
  /** 结束类型；未结束为 null */
  readonly exit: SessionExit | null;
  /** 失败原因或结束说明 */
  readonly notice: string | null;
  /** 本次连接启用的已废弃算法；空数组表示全部推荐 */
  readonly algoRisk: readonly string[];
  /** 连续静默达到阈值，标签状态点改为空心环 */
  readonly suspect: boolean;
}

/** 一条尚未归属标签的事件，保留到达顺序。 */
type BufferedEvent =
  | { readonly kind: 'state'; readonly payload: SessionStateEvent }
  | { readonly kind: 'exit'; readonly payload: SessionExitPayload };

/** 按会话标识暂存的事件表。 */
type PendingEvents = ReadonlyMap<string, readonly BufferedEvent[]>;

interface SessionsState {
  readonly tabs: SessionTab[];
  readonly activeKey: string | null;
  /** 尚未 attach 的事件，按会话标识索引 */
  readonly pending: PendingEvents;
  readonly open: (connId: string, title: string) => string;
  readonly close: (key: string) => void;
  readonly activate: (key: string) => void;
  readonly attach: (key: string, sessionId: string) => void;
  readonly reconnect: (key: string) => void;
  readonly fail: (key: string, notice: string) => void;
  readonly note: (key: string, notice: string) => void;
  /** 只改标签显示名，不改连接名 */
  readonly rename: (key: string, title: string) => void;
}

let nextKey = 1;
let nextOrdinal = 1;

/**
 * 事件订阅闸门。
 *
 * 界面在发起会话前 await 它，确保订阅先建立；否则最早的一两条事件没有接收方，
 * 连暂存的机会都没有。可变状态放在闭包里，不对外暴露。
 */
function createEventGate(): { readonly ready: Promise<void>; readonly markReady: () => void } {
  let resolveReady = (): void => {};
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  return {
    ready,
    markReady: () => {
      resolveReady();
    },
  };
}

const eventGate = createEventGate();

/** 事件订阅是否就绪；界面在调用 `session_open` 前 await 它。 */
export function sessionEventsReady(): Promise<void> {
  return eventGate.ready;
}

/** 标签展示名：两位序号 + 连接名。 */
export function tabLabel(tab: Pick<SessionTab, 'ordinal' | 'title'>): string {
  return `${String(tab.ordinal).padStart(2, '0')} ${tab.title}`;
}

/** 把一条事件归约进标签。 */
function applyEvent(tab: SessionTab, event: BufferedEvent): SessionTab {
  if (event.kind === 'state') {
    return {
      ...tab,
      phase: event.payload.phase,
      exit: event.payload.exit,
      notice: event.payload.error?.message ?? tab.notice,
      algoRisk: event.payload.algo_risk,
      suspect: event.payload.suspect,
    };
  }
  const reason = event.payload.reason;
  return {
    ...tab,
    exit: event.payload.exit,
    notice: reason === '' ? tab.notice : reason,
  };
}

/** 把事件放进待回放缓冲，会话数与单会话事件数都有上限。 */
function pushPending(
  pending: PendingEvents,
  sessionId: string,
  event: BufferedEvent,
): PendingEvents {
  const next = new Map(pending);
  const existing = next.get(sessionId) ?? [];
  const merged = [...existing, event];
  const bounded = merged.length > MAX_PENDING_EVENTS ? merged.slice(-MAX_PENDING_EVENTS) : merged;
  // 先删再插，让 Map 的插入顺序始终是「最近有事件」的顺序，便于按上限淘汰
  next.delete(sessionId);
  next.set(sessionId, bounded);
  if (next.size > MAX_PENDING_SESSIONS) {
    const [oldest] = next.keys();
    if (oldest !== undefined) {
      next.delete(oldest);
    }
  }
  return next;
}

/** 事件入口：能立刻归属到标签就直接写，否则暂存等 `attach` 回放。 */
function ingest(event: BufferedEvent): void {
  const sessionId = event.payload.session_id;
  useSessionsStore.setState((state) => {
    const owned = state.tabs.some((tab) => tab.sessionId === sessionId);
    if (owned) {
      return {
        tabs: state.tabs.map((tab) =>
          tab.sessionId === sessionId ? applyEvent(tab, event) : tab,
        ),
      };
    }
    // 结束事件是终态：没有标签归属（标签已关或不属于本窗口）时直接丢弃，不留缓冲
    if (event.kind === 'exit') {
      return {};
    }
    return { pending: pushPending(state.pending, sessionId, event) };
  });
}

/** 收到 `session:state`。 */
export function ingestSessionState(payload: SessionStateEvent): void {
  ingest({ kind: 'state', payload });
}

/** 收到 `session:exit`。 */
export function ingestSessionExit(payload: SessionExitPayload): void {
  ingest({ kind: 'exit', payload });
}

export const useSessionsStore = create<SessionsState>((set) => ({
  tabs: [],
  activeKey: null,
  pending: new Map(),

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
          reconnectTick: 0,
          phase: 'resolving',
          exit: null,
          notice: null,
          algoRisk: [],
          suspect: false,
        },
      ],
      activeKey: key,
    }));
    return key;
  },

  close: (key) => {
    set((state) => {
      const closing = state.tabs.find((tab) => tab.key === key);
      const tabs = state.tabs.filter((tab) => tab.key !== key);
      const pending = new Map(state.pending);
      if (closing !== undefined && closing.sessionId !== null) {
        pending.delete(closing.sessionId);
      }
      return {
        tabs,
        pending,
        activeKey: state.activeKey === key ? (tabs.at(-1)?.key ?? null) : state.activeKey,
      };
    });
  },

  activate: (key) => {
    set({ activeKey: key });
  },

  attach: (key, sessionId) => {
    set((state) => {
      const buffered = state.pending.get(sessionId) ?? [];
      const pending = new Map(state.pending);
      pending.delete(sessionId);
      const tabs = state.tabs.map((tab) => {
        if (tab.key !== key) {
          return tab;
        }
        const attached: SessionTab = {
          ...tab,
          sessionId,
          phase: 'resolving',
          exit: null,
          notice: null,
          algoRisk: [],
          suspect: false,
        };
        return buffered.reduce(applyEvent, attached);
      });
      return { tabs, pending };
    });
  },

  reconnect: (key) => {
    // 不清 sessionId：新会话要用它调 `session_reconnect`，终端也据此保留历史。
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.key === key
          ? {
              ...tab,
              reconnectTick: tab.reconnectTick + 1,
              phase: 'resolving',
              exit: null,
              notice: null,
              algoRisk: [],
              suspect: false,
            }
          : tab,
      ),
    }));
  },

  fail: (key, notice) => {
    // 同步失败没有事件可回填，必须同时写相位，否则标签停在「连接中」且重连入口不可用。
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.key === key ? { ...tab, phase: 'failed', notice } : tab,
      ),
    }));
  },

  note: (key, notice) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, notice } : tab)),
    }));
  },

  rename: (key, title) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, title } : tab)),
    }));
  },
}));

/** 订阅后端会话事件；返回取消订阅函数。 */
export async function initSessionEvents(): Promise<() => void> {
  let stopState: (() => void) | null = null;
  let stopExit: (() => void) | null = null;

  try {
    stopState = await onSessionState(ingestSessionState);
    stopExit = await onSessionExit(ingestSessionExit);
  } finally {
    // 订阅失败也要放行，否则界面永远等不到事件就绪而无法发起会话
    eventGate.markReady();
  }

  return () => {
    stopState?.();
    stopExit?.();
  };
}
