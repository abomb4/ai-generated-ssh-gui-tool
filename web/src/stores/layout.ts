// 布局切片：布局树、焦点分屏、标签所属分屏与活动标记。
// Ref: TASK-0007 / FR-012、FR-013、FR-017、DD-0001 4.3.1「状态切片」、4.3.2
//
// 布局只在前端、不落盘；标签的生命周期仍由 `stores/sessions.ts` 持有，
// 本切片只记录标签挂在哪个分屏，并负责派发打开与关闭会话。
// 依赖方向单向：layout -> sessions，sessions 不引用布局。

import { create } from 'zustand';

import {
  addTab,
  closeOtherTabs as closeOtherTabsInTree,
  collectGroups,
  createGroup,
  dropTab as applyDrop,
  equalizeSplit,
  findGroup,
  findGroupOfTab,
  nextGroupId,
  removeGroup,
  removeTab,
  sanitizeLayout,
  setActiveTab,
  setSplitRatios,
  splitGroup,
} from '../shell/layout/tree';
import type { DropSide, GroupNode, LayoutNode, TreeIds } from '../shell/layout/tree';
import { useSessionsStore } from './sessions';

/** 可切分方向（不含合并到标签条）。 */
export type SplitSide = Exclude<DropSide, 'center'>;

interface LayoutState {
  /** 布局根 */
  readonly root: LayoutNode;
  /** 焦点分屏；切分、新开标签都落在这里 */
  readonly focusGroupId: string;
  /** 非激活标签收到输出的标记；切入即清除 */
  readonly activity: ReadonlySet<string>;
  /** 新建标签并挂到焦点分屏，返回标签键 */
  readonly openTab: (connId: string, title: string) => string;
  /** 关闭标签；标签所在分屏变空即回收 */
  readonly closeTab: (tabKey: string) => void;
  /** 关闭分屏及其全部标签 */
  readonly closeGroup: (groupId: string) => void;
  /** 关闭分屏内其它标签 */
  readonly closeOtherTabs: (groupId: string, keepTabKey: string) => void;
  /** 切换分屏内的激活标签 */
  readonly activateTab: (groupId: string, tabKey: string) => void;
  /** 设置焦点分屏 */
  readonly focus: (groupId: string) => void;
  /** 在焦点分屏的指定方向切分，并把当前会话复制过去 */
  readonly splitWithCopy: (side: SplitSide) => void;
  /** 处理标签落点：边缘切分，中间并入标签条 */
  readonly dropTab: (
    tabKey: string,
    targetGroupId: string,
    side: DropSide,
    index: number,
  ) => void;
  /** 标记非激活标签有新输出 */
  readonly noteActivity: (tabKey: string) => void;
  /** 重命名标签（只改显示名） */
  readonly renameTab: (tabKey: string, title: string) => void;
  /** 更新切分比例 */
  readonly setRatios: (splitId: string, ratios: readonly number[]) => void;
  /** 当前层比例均分 */
  readonly equalize: (splitId: string) => void;
  /** 焦点在分屏间循环 */
  readonly stepFocus: (step: 1 | -1) => void;
  /** 回到默认单窗格（不恢复上次布局） */
  readonly reset: () => void;
}

/** 新建节点标识；闭包内自增，不暴露给外部。 */
function createIds(): TreeIds {
  let nextGroup = 0;
  let nextSplit = 0;
  return {
    group: () => {
      nextGroup += 1;
      return `g${nextGroup}`;
    },
    split: () => {
      nextSplit += 1;
      return `s${nextSplit}`;
    },
  };
}

/** 标签键是否仍由会话切片持有，供布局自检使用。 */
function tabExists(tabKey: string): boolean {
  return useSessionsStore.getState().tabs.some((tab) => tab.key === tabKey);
}

/** 焦点分屏不存在时退到深度优先的第一个分屏。 */
function resolveFocus(root: LayoutNode, focusGroupId: string): GroupNode {
  const found = findGroup(root, focusGroupId);
  if (found !== null) {
    return found;
  }
  const [first] = collectGroups(root);
  if (first === undefined) {
    throw new Error('布局树没有分屏');
  }
  return first;
}

/** 去掉一个标签的活动标记。 */
function withoutActivity(activity: ReadonlySet<string>, tabKey: string): ReadonlySet<string> {
  if (!activity.has(tabKey)) {
    return activity;
  }
  const next = new Set(activity);
  next.delete(tabKey);
  return next;
}

/** 关闭一批标签：移除活动标记并通知会话切片销毁。 */
function closeSessions(
  activity: ReadonlySet<string>,
  tabKeys: readonly string[],
): ReadonlySet<string> {
  let next = activity;
  for (const tabKey of tabKeys) {
    next = withoutActivity(next, tabKey);
    useSessionsStore.getState().close(tabKey);
  }
  return next;
}

const ids = createIds();
const initialRoot = createGroup(ids.group());

/** 单测使用的默认布局：一个空分屏。 */
export function createDefaultLayout(): {
  readonly root: LayoutNode;
  readonly focusGroupId: string;
  readonly activity: ReadonlySet<string>;
} {
  const root = createGroup(ids.group());
  return { root, focusGroupId: root.id, activity: new Set<string>() };
}

export const useLayoutStore = create<LayoutState>((set, get) => ({
  root: initialRoot,
  focusGroupId: initialRoot.id,
  activity: new Set<string>(),

  openTab: (connId, title) => {
    const tabKey = useSessionsStore.getState().open(connId, title);
    const state = get();
    const target = resolveFocus(state.root, state.focusGroupId);
    set((previous) => ({
      root: sanitizeLayout(addTab(previous.root, target.id, tabKey), tabExists, ids),
      focusGroupId: target.id,
      activity: withoutActivity(previous.activity, tabKey),
    }));
    return tabKey;
  },

  closeTab: (tabKey) => {
    const state = get();
    const group = findGroupOfTab(state.root, tabKey);
    if (group === null) {
      useSessionsStore.getState().close(tabKey);
      return;
    }
    const pruned = removeTab(state.root, group.id, tabKey);
    const remaining = findGroup(pruned, group.id);
    let root = pruned;
    let focusGroupId = state.focusGroupId;
    if (remaining === null || remaining.tabs.length === 0) {
      const recycled = removeGroup(pruned, group.id, ids);
      root = recycled.root;
      focusGroupId = nextGroupId(root, group.id, 1) ?? root.id;
    }
    set({ root, focusGroupId, activity: withoutActivity(state.activity, tabKey) });
    useSessionsStore.getState().close(tabKey);
  },

  closeGroup: (groupId) => {
    const state = get();
    const recycled = removeGroup(state.root, groupId, ids);
    if (recycled.root === state.root) {
      return;
    }
    const focusGroupId = nextGroupId(recycled.root, groupId, 1) ?? recycled.root.id;
    set({
      root: recycled.root,
      focusGroupId,
      activity: closeSessions(state.activity, recycled.removedTabs),
    });
  },

  closeOtherTabs: (groupId, keepTabKey) => {
    const state = get();
    const result = closeOtherTabsInTree(state.root, groupId, keepTabKey);
    if (result.root === state.root) {
      return;
    }
    set({
      root: result.root,
      activity: closeSessions(state.activity, result.removedTabs),
    });
  },

  activateTab: (groupId, tabKey) => {
    const state = get();
    set({
      root: setActiveTab(state.root, groupId, tabKey),
      focusGroupId: groupId,
      activity: withoutActivity(state.activity, tabKey),
    });
    useSessionsStore.getState().activate(tabKey);
  },

  focus: (groupId) => {
    const state = get();
    if (state.focusGroupId === groupId) {
      return;
    }
    if (findGroup(state.root, groupId) === null) {
      return;
    }
    set({ focusGroupId: groupId });
  },

  splitWithCopy: (side) => {
    const state = get();
    const group = resolveFocus(state.root, state.focusGroupId);
    const sourceKey = group.activeTab;
    if (sourceKey === null) {
      return;
    }
    const sessions = useSessionsStore.getState();
    const source = sessions.tabs.find((tab) => tab.key === sourceKey);
    if (source === undefined) {
      return;
    }
    const newKey = sessions.open(source.connId, source.title);
    const newGroup = createGroup(ids.group(), [newKey]);
    set({
      root: sanitizeLayout(
        splitGroup(state.root, group.id, side, newGroup, ids),
        tabExists,
        ids,
      ),
      focusGroupId: newGroup.id,
      activity: withoutActivity(state.activity, newKey),
    });
  },

  dropTab: (tabKey, targetGroupId, side, index) => {
    const state = get();
    const result = applyDrop(state.root, tabKey, targetGroupId, side, index, ids);
    if (!result.moved) {
      return;
    }
    set({
      root: sanitizeLayout(result.root, tabExists, ids),
      focusGroupId: targetGroupId,
    });
  },

  noteActivity: (tabKey) => {
    const state = get();
    if (state.activity.has(tabKey)) {
      return;
    }
    const next = new Set(state.activity);
    next.add(tabKey);
    set({ activity: next });
  },

  renameTab: (tabKey, title) => {
    useSessionsStore.getState().rename(tabKey, title);
  },

  setRatios: (splitId, ratios) => {
    set((state) => ({ root: setSplitRatios(state.root, splitId, ratios) }));
  },

  equalize: (splitId) => {
    set((state) => ({ root: equalizeSplit(state.root, splitId) }));
  },

  stepFocus: (step) => {
    const state = get();
    const next = nextGroupId(state.root, state.focusGroupId, step);
    if (next !== null) {
      set({ focusGroupId: next });
    }
  },

  reset: () => {
    const root = createGroup(ids.group());
    set({ root, focusGroupId: root.id, activity: new Set<string>() });
  },
}));
