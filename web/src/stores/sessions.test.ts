// Ref: TASK-0006 / DD-0001 4.3.2「标签条」
import { beforeEach, describe, expect, it } from 'vitest';

import { tabLabel, useSessionsStore } from './sessions';
import type { SessionTab } from './sessions';

function reset(): void {
  useSessionsStore.setState({ tabs: [], activeKey: null });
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

  it('重连记录来源标识、清空当前标识并提升代数', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    useSessionsStore.getState().attach(key, 's-0001');
    useSessionsStore.getState().reconnect(key);
    const tab = tabOf(key);
    expect(tab.reconnectFrom).toBe('s-0001');
    expect(tab.sessionId).toBeNull();
    expect(tab.generation).toBe(1);
    expect(tab.phase).toBe('resolving');
  });

  it('重连成功后清空来源标识', () => {
    const key = useSessionsStore.getState().open('c1', 'a');
    useSessionsStore.getState().attach(key, 's-0001');
    useSessionsStore.getState().reconnect(key);
    useSessionsStore.getState().attach(key, 's-0002');
    const tab = tabOf(key);
    expect(tab.sessionId).toBe('s-0002');
    expect(tab.reconnectFrom).toBeNull();
    expect(tab.generation).toBe(1);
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
});
