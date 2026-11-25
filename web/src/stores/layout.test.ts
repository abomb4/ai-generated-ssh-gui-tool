// Ref: TASK-0007 / FR-012、FR-013、DD-0001 4.3.1「状态切片」、4.3.2
import { beforeEach, describe, expect, it } from 'vitest';

import { createDefaultLayout, useLayoutStore } from './layout';
import { useSessionsStore } from './sessions';
import { collectGroups, findGroupOfTab } from '../shell/layout/tree';
import type { GroupNode } from '../shell/layout/tree';

function asGroup(node: ReturnType<typeof useLayoutStore.getState>['root']): GroupNode {
  if (node.kind !== 'group') {
    throw new Error('期望分屏节点');
  }
  return node;
}

function reset(): void {
  useSessionsStore.setState({ tabs: [], activeKey: null, pending: new Map() });
  useLayoutStore.setState(createDefaultLayout());
}

function state(): ReturnType<typeof useLayoutStore.getState> {
  return useLayoutStore.getState();
}

function groupCount(): number {
  return collectGroups(state().root).length;
}

describe('布局切片：标签', () => {
  beforeEach(reset);

  it('shouldAttachNewTabToFocusedGroup', () => {
    const key = state().openTab('c1', 'server1');
    const group = asGroup(state().root);
    expect(group.tabs).toEqual([key]);
    expect(group.activeTab).toBe(key);
    expect(useSessionsStore.getState().tabs).toHaveLength(1);
  });

  it('shouldCloseSessionWhenClosingTab', () => {
    const key = state().openTab('c1', 'server1');
    state().closeTab(key);
    expect(asGroup(state().root).tabs).toEqual([]);
    expect(useSessionsStore.getState().tabs).toHaveLength(0);
  });

  it('shouldRecycleSplitWhenItsLastTabCloses', () => {
    const first = state().openTab('c1', 'a');
    state().splitWithCopy('right');
    expect(groupCount()).toBe(2);
    const second = useSessionsStore.getState().tabs[1]?.key;
    expect(second).toBeDefined();
    state().closeTab(second ?? '');
    expect(groupCount()).toBe(1);
    expect(asGroup(state().root).tabs).toEqual([first]);
  });

  it('shouldCopySessionWhenSplitting', () => {
    const key = state().openTab('c1', 'a');
    state().splitWithCopy('down');
    const sessions = useSessionsStore.getState().tabs;
    expect(sessions).toHaveLength(2);
    expect(sessions[1]?.connId).toBe('c1');
    expect(sessions[1]?.key).not.toBe(key);
    expect(groupCount()).toBe(2);
    const focused = collectGroups(state().root).some(
      (group) => group.id === state().focusGroupId,
    );
    expect(focused).toBe(true);
  });

  it('shouldRenameTabWithoutTouchingConnection', () => {
    const key = state().openTab('c1', 'a');
    state().renameTab(key, '重命名');
    const tab = useSessionsStore.getState().tabs.find((item) => item.key === key);
    expect(tab?.title).toBe('重命名');
    expect(tab?.connId).toBe('c1');
  });

  it('shouldCloseOtherTabsInGroup', () => {
    const keep = state().openTab('c1', 'a');
    state().openTab('c2', 'b');
    state().openTab('c3', 'c');
    const groupId = asGroup(state().root).id;
    state().closeOtherTabs(groupId, keep);
    expect(asGroup(state().root).tabs).toEqual([keep]);
    expect(useSessionsStore.getState().tabs).toHaveLength(1);
  });
});

describe('布局切片：分屏与焦点', () => {
  beforeEach(reset);

  it('shouldMoveTabBetweenGroupsOnCenterDrop', () => {
    const left = state().openTab('c1', 'a');
    state().splitWithCopy('right');
    const rightTab = useSessionsStore.getState().tabs[1]?.key ?? '';
    const leftGroup = findGroupOfTab(state().root, left);
    state().dropTab(rightTab, leftGroup?.id ?? '', 'center', 0);
    expect(asGroup(state().root).tabs).toEqual([rightTab, left]);
    expect(groupCount()).toBe(1);
  });

  it('shouldSplitTargetWhenDroppingOnEdge', () => {
    const left = state().openTab('c1', 'a');
    state().openTab('c2', 'b');
    const leftGroup = findGroupOfTab(state().root, left);
    const movedTab = useSessionsStore.getState().tabs[1]?.key ?? '';
    state().dropTab(movedTab, leftGroup?.id ?? '', 'down', 0);
    expect(groupCount()).toBe(2);
  });

  it('shouldClearActivityWhenActivatingTab', () => {
    const first = state().openTab('c1', 'a');
    const second = state().openTab('c2', 'b');
    state().noteActivity(first);
    expect(state().activity.has(first)).toBe(true);
    const groupId = asGroup(state().root).id;
    state().activateTab(groupId, first);
    expect(state().activity.has(first)).toBe(false);
    expect(asGroup(state().root).activeTab).toBe(first);
    expect(second).toBeTruthy();
  });

  it('shouldCycleFocusThroughGroups', () => {
    state().openTab('c1', 'a');
    state().splitWithCopy('right');
    state().splitWithCopy('down');
    expect(groupCount()).toBe(3);
    const start = state().focusGroupId;
    state().stepFocus(1);
    state().stepFocus(1);
    state().stepFocus(1);
    expect(state().focusGroupId).toBe(start);
  });

  it('shouldClampRatiosWhenResizing', () => {
    state().openTab('c1', 'a');
    state().splitWithCopy('right');
    const split = state().root;
    if (split.kind !== 'split') {
      throw new Error('期望根为切分节点');
    }
    state().setRatios(split.id, [0.99, 0.01]);
    const current = state().root;
    if (current.kind !== 'split') {
      throw new Error('期望根为切分节点');
    }
    expect(current.ratios[0]).toBeCloseTo(0.9, 6);
    expect(current.ratios[1]).toBeCloseTo(0.1, 6);
  });

  it('shouldCloseWholeGroupAndItsSessions', () => {
    state().openTab('c1', 'a');
    state().splitWithCopy('right');
    state().openTab('c2', 'b');
    const groupId = state().focusGroupId;
    state().closeGroup(groupId);
    expect(groupCount()).toBe(1);
    expect(useSessionsStore.getState().tabs).toHaveLength(1);
  });

  it('shouldResetToSingleEmptyGroup', () => {
    state().openTab('c1', 'a');
    state().splitWithCopy('right');
    state().reset();
    const group = asGroup(state().root);
    expect(group.tabs).toEqual([]);
    expect(state().focusGroupId).toBe(group.id);
  });
});
