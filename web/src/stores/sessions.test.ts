// Ref: TASK-0006 / DD-0001 4.3.2「标签条」
import { beforeEach, describe, expect, it } from 'vitest';

import type { SessionExitPayload, SessionStateEvent } from '../ipc/gateway';
import type { SessionExit } from '../types/generated/SessionExit';
import type { SessionPhase } from '../types/generated/SessionPhase';
import type { SessionUiState } from '../types/generated/SessionUiState';
import { ingestSessionExit, ingestSessionState, tabLabel, useSessionsStore } from './sessions';
import type { SessionTab } from './sessions';

function reset(): void {
  useSessionsStore.setState({ tabs: [], activeKey: null, pending: new Map() });
}

function uiStateOf(phase: SessionPhase): SessionUiState {
  if (phase === 'failed') {
    return 'failed';
  }
  if (phase === 'ready') {
    return 'connected';
  }
  if (phase === 'closed' || phase === 'closing') {
    return 'disconnected';
  }
  return 'connecting';
}

function stateEvent(
  sessionId: string,
  phase: SessionPhase,
  exit: SessionExit | null = null,
): SessionStateEvent {
  return {
    session_id: sessionId,
    phase,
    ui_state: uiStateOf(phase),
    exit,
    error: null,
    algo_risk: [],
    suspect: false,
  };
}

function exitEvent(sessionId: string, exit: SessionExit): SessionExitPayload {
  return { session_id: sessionId, exit, reason: '' };
}

function tabAt(index: number): SessionTab {
  const tab = useSessionsStore.getState().tabs[index];
  if (tab === undefined) {
    throw new Error(`缺少第 ${index} 个标签`);
  }
  return tab;
}

function tabOf(key: string): SessionTab {
  const tab = useSessionsStore.getState().tabs.find((item) => item.key === key);
  if (tab === undefined) {
    throw new Error(`缺少标签 ${key}`);
  }
  return tab;
}

describe('会话标签', () => {
  beforeEach(reset);

  it('序号从 01 起递增，标签名为「序号 连接名」', () => {
    const first = useSessionsStore.getState().open('c1', 'server1');
    const second = useSessionsStore.getState().open('c2', 'server2');
    expect(tabAt(0).key).toBe(first);
    expect(tabAt(1).key).toBe(second);
    expect(tabLabel(tabAt(0))).toBe('01 server1');
    expect(tabLabel(tabAt(1))).toBe('02 server2');
  });

  it('新开标签自动激活，关闭后回退到最后一个', () => {
    const first = useSessionsStore.getState().open('c1', 'a');
    const second = useSessionsStore.getState().open('c2', 'b');
    expect(useSessionsStore.getState().activeKey).toBe(second);
    useSessionsStore.getState().close(second);
    expect(useSessionsStore.getState().activeKey).toBe(first);
    useSessionsStore.getState().close(first);
    expect(useSessionsStore.getState().activeKey).toBeNull();
  });

  it('重连保留会话标识并提升计数（终端不重建）', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    useSessionsStore.getState().attach(key, 's-0001');
    useSessionsStore.getState().reconnect(key);
    const tab = tabOf(key);
    expect(tab.sessionId).toBe('s-0001');
    expect(tab.reconnectTick).toBe(1);
    expect(tab.phase).toBe('resolving');
  });

  it('重连完成后标识换新、计数不变', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    useSessionsStore.getState().attach(key, 's-0001');
    useSessionsStore.getState().reconnect(key);
    useSessionsStore.getState().attach(key, 's-0002');
    const tab = tabOf(key);
    expect(tab.sessionId).toBe('s-0002');
    expect(tab.reconnectTick).toBe(1);
  });

  it('切换激活项不改变标签数量与会话标识', () => {
    const first = useSessionsStore.getState().open('c1', 'a');
    const second = useSessionsStore.getState().open('c2', 'b');
    useSessionsStore.getState().attach(first, 's-0001');
    useSessionsStore.getState().activate(first);
    expect(useSessionsStore.getState().tabs).toHaveLength(2);
    expect(tabOf(first).sessionId).toBe('s-0001');
    expect(useSessionsStore.getState().activeKey).toBe(first);
    expect(tabOf(second).sessionId).toBeNull();
  });

  it('标识落表前到达的失败事件在 attach 后回填', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    // 此时标签还不知道会话标识，事件按会话标识暂存而不是被丢掉
    ingestSessionState(stateEvent('s-0007', 'failed', 'error'));
    expect(tabOf(key).phase).toBe('resolving');
    expect(tabOf(key).sessionId).toBeNull();

    useSessionsStore.getState().attach(key, 's-0007');
    expect(tabOf(key).phase).toBe('failed');
    expect(tabOf(key).exit).toBe('error');
  });

  it('回填按到达顺序应用，结束事件给出最终相位', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    ingestSessionState(stateEvent('s-0008', 'ready'));
    ingestSessionState(stateEvent('s-0008', 'closed', 'remote-abnormal'));
    ingestSessionExit(exitEvent('s-0008', 'remote-abnormal'));

    useSessionsStore.getState().attach(key, 's-0008');
    expect(tabOf(key).phase).toBe('closed');
    expect(tabOf(key).exit).toBe('remote-abnormal');
  });

  it('无标签归属的结束事件不滞留缓冲', () => {
    ingestSessionExit(exitEvent('s-9999', 'user'));
    expect(useSessionsStore.getState().pending.size).toBe(0);
  });

  it('同步失败同时写相位与提示，重连入口可用', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    useSessionsStore.getState().fail(key, '连接被拒绝');
    expect(tabOf(key).phase).toBe('failed');
    expect(tabOf(key).notice).toBe('连接被拒绝');
  });

  it('事件只写到标识匹配的标签，不串到其它标签', () => {
    const first = useSessionsStore.getState().open('c1', 'a');
    const second = useSessionsStore.getState().open('c2', 'b');
    useSessionsStore.getState().attach(first, 's-0001');
    useSessionsStore.getState().attach(second, 's-0002');

    ingestSessionState(stateEvent('s-0001', 'ready'));
    expect(tabOf(first).phase).toBe('ready');
    expect(tabOf(second).phase).toBe('resolving');
  });
});
