// 布局树纯函数：切分、回收、移动标签、比例归一与焦点循环。
// Ref: TASK-0007 / FR-013、FR-017、DD-0001 4.3.2「布局树」
//
// 深嵌套一律用显式栈遍历，不递归；不设层数上限（FR-013、Q-044）。
// 所有函数返回新树，不修改入参，便于在 store 里做不可变更新与单测。

/** 分隔方向：`row` 为左右排列子节点，`column` 为上下排列。 */
export type SplitDirection = 'row' | 'column';

/** 拖拽落点：四向切分或并入标签条。 */
export type DropSide = 'left' | 'right' | 'up' | 'down' | 'center';

/** 比例下界（DD-0001 4.3.2 不变量 4）。 */
export const MIN_RATIO = 0.1;

/** 比例上界（DD-0001 4.3.2 不变量 4）。 */
export const MAX_RATIO = 0.9;

/** 新插入子节点的初始权重，最终由归一化决定占比。 */
const INSERT_WEIGHT = 1;

/** 一个分屏叶子：标签键数组与激活标签。 */
export interface GroupNode {
  readonly kind: 'group';
  readonly id: string;
  readonly tabs: readonly string[];
  readonly activeTab: string | null;
}

/** 一个切分节点：方向、子节点与比例。 */
export interface SplitNode {
  readonly kind: 'split';
  readonly id: string;
  readonly direction: SplitDirection;
  readonly children: readonly LayoutNode[];
  readonly ratios: readonly number[];
}

/** 布局树节点。 */
export type LayoutNode = GroupNode | SplitNode;

/** 新建节点时需要的标识来源，由调用方注入以保证函数可重复。 */
export interface TreeIds {
  readonly group: () => string;
  readonly split: () => string;
}

/** 节点标识是否存在的判定，用于校验标签引用。 */
export type TabExists = (tabKey: string) => boolean;

/** 抛给调用方的非法树形，只在校验失败时出现。 */
const INVALID_TREE = '布局树结构非法';

/** 新建一个分屏；`activeTab` 取首个标签。 */
export function createGroup(
  id: string,
  tabs: readonly string[] = [],
  activeTab: string | null = null,
): GroupNode {
  const first = tabs[0] ?? null;
  let active = activeTab;
  if (active !== null && !tabs.includes(active)) {
    active = null;
  }
  return { kind: 'group', id, tabs: [...tabs], activeTab: active ?? first };
}

/** 切分方向：左右为 `row`，上下为 `column`。 */
export function directionOf(side: Exclude<DropSide, 'center'>): SplitDirection {
  if (side === 'left' || side === 'right') {
    return 'row';
  }
  return 'column';
}

/** 落点是否插在目标之前（左、上）。 */
export function isBefore(side: Exclude<DropSide, 'center'>): boolean {
  return side === 'left' || side === 'up';
}

/** 比例夹到 0.1 至 0.9；非有限值取下界，避免 NaN 进入渲染。 */
export function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_RATIO;
  }
  if (value < MIN_RATIO) {
    return MIN_RATIO;
  }
  if (value > MAX_RATIO) {
    return MAX_RATIO;
  }
  return value;
}

/**
 * 比例归一：先逐个夹到 0.1 至 0.9，再按总和归一。
 *
 * 子节点超过 5 个时下界无法同时满足，此时以归一化结果为准（DD-0001 4.3.2）。
 */
export function normalizeRatios(ratios: readonly number[]): number[] {
  if (ratios.length === 0) {
    return [];
  }
  const clamped = ratios.map((value) => clampRatio(value));
  const sum = clamped.reduce((total, value) => total + value, 0);
  if (sum <= 0) {
    const even = 1 / clamped.length;
    return clamped.map(() => even);
  }
  return clamped.map((value) => value / sum);
}

/** 均分权重。 */
export function equalizeRatios(count: number): number[] {
  if (count <= 0) {
    return [];
  }
  const even = 1 / count;
  return Array.from({ length: count }, () => even);
}

/**
 * 拖动分隔条：只改相邻两个比例，其余不动。
 *
 * 返回结果总和与原值一致，边界由 `MIN_RATIO` / `MAX_RATIO` 夹取。
 */
export function resizeAdjacent(
  ratios: readonly number[],
  index: number,
  delta: number,
): number[] {
  const left = ratios[index];
  const right = ratios[index + 1];
  if (left === undefined || right === undefined) {
    return normalizeRatios(ratios);
  }
  const total = left + right;
  const lower = Math.max(MIN_RATIO, total - MAX_RATIO);
  const upper = Math.min(MAX_RATIO, total - MIN_RATIO);
  const nextLeft = Math.min(Math.max(left + delta, lower), upper);
  const nextRight = total - nextLeft;
  const next = [...ratios];
  next[index] = nextLeft;
  next[index + 1] = nextRight;
  return normalizeRatios(next);
}

/** 按深度优先顺序收集分屏（显式栈，不递归）。 */
export function collectGroups(root: LayoutNode): GroupNode[] {
  const groups: GroupNode[] = [];
  const stack: LayoutNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) {
      break;
    }
    if (node.kind === 'group') {
      groups.push(node);
      continue;
    }
    for (let index = node.children.length - 1; index >= 0; index -= 1) {
      const child = node.children[index];
      if (child !== undefined) {
        stack.push(child);
      }
    }
  }
  return groups;
}

/** 按深度优先顺序列出分屏标识。 */
export function collectGroupIds(root: LayoutNode): string[] {
  return collectGroups(root).map((group) => group.id);
}

/** 每个分屏各自激活标签的集合，供终端视图判断可见性。 */
export function activeTabKeys(root: LayoutNode): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const group of collectGroups(root)) {
    if (group.activeTab !== null) {
      keys.add(group.activeTab);
    }
  }
  return keys;
}

/** 分屏总数。 */
export function countGroups(root: LayoutNode): number {
  return collectGroups(root).length;
}

/** 查找分屏。 */
export function findGroup(root: LayoutNode, groupId: string): GroupNode | null {
  const stack: LayoutNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) {
      break;
    }
    if (node.kind === 'group') {
      if (node.id === groupId) {
        return node;
      }
      continue;
    }
    for (const child of node.children) {
      stack.push(child);
    }
  }
  return null;
}

/** 查找标签所在分屏。 */
export function findGroupOfTab(root: LayoutNode, tabKey: string): GroupNode | null {
  for (const group of collectGroups(root)) {
    if (group.tabs.includes(tabKey)) {
      return group;
    }
  }
  return null;
}

/** 查找切分节点。 */
export function findSplit(root: LayoutNode, splitId: string): SplitNode | null {
  const stack: LayoutNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) {
      break;
    }
    if (node.kind === 'group') {
      continue;
    }
    if (node.id === splitId) {
      return node;
    }
    for (const child of node.children) {
      stack.push(child);
    }
  }
  return null;
}

/** 从根到目标节点的子索引路径；找不到返回 null。 */
export function pathTo(root: LayoutNode, nodeId: string): number[] | null {
  interface Frame {
    readonly node: LayoutNode;
    readonly path: number[];
  }
  const stack: Frame[] = [{ node: root, path: [] }];
  while (stack.length > 0) {
    const frame = stack.pop();
    if (frame === undefined) {
      break;
    }
    if (frame.node.id === nodeId) {
      return frame.path;
    }
    if (frame.node.kind === 'split') {
      for (let index = frame.node.children.length - 1; index >= 0; index -= 1) {
        const child = frame.node.children[index];
        if (child !== undefined) {
          stack.push({ node: child, path: [...frame.path, index] });
        }
      }
    }
  }
  return null;
}

/** 取指定路径的节点。 */
export function nodeAt(root: LayoutNode, path: readonly number[]): LayoutNode {
  let cursor = root;
  for (const index of path) {
    if (cursor.kind !== 'split') {
      throw new Error(INVALID_TREE);
    }
    const child = cursor.children[index];
    if (child === undefined) {
      throw new Error(INVALID_TREE);
    }
    cursor = child;
  }
  return cursor;
}

/** 沿路径自底向上重建父节点，替换末端节点。 */
function rebuildPath(root: LayoutNode, path: readonly number[], next: LayoutNode): LayoutNode {
  const ancestors: SplitNode[] = [];
  let cursor = root;
  for (const index of path) {
    if (cursor.kind !== 'split') {
      throw new Error(INVALID_TREE);
    }
    ancestors.push(cursor);
    const child = cursor.children[index];
    if (child === undefined) {
      throw new Error(INVALID_TREE);
    }
    cursor = child;
  }
  let rebuilt = next;
  for (let depth = ancestors.length - 1; depth >= 0; depth -= 1) {
    const parent = ancestors[depth];
    const index = path[depth];
    if (parent === undefined || index === undefined) {
      throw new Error(INVALID_TREE);
    }
    const children = [...parent.children];
    children[index] = rebuilt;
    rebuilt = { ...parent, children };
  }
  return rebuilt;
}

/** 替换一个分屏；分屏不存在时原样返回。 */
export function updateGroup(
  root: LayoutNode,
  groupId: string,
  updater: (group: GroupNode) => GroupNode,
): LayoutNode {
  const path = pathTo(root, groupId);
  if (path === null) {
    return root;
  }
  const current = nodeAt(root, path);
  if (current.kind !== 'group') {
    return root;
  }
  return rebuildPath(root, path, updater(current));
}

/**
 * 切分一个分屏。
 *
 * 父节点方向与本次相同时把新分屏插入父节点相邻位置，不再多套一层
 * （DD-0001 4.3.2 操作 1）。
 */
export function splitGroup(
  root: LayoutNode,
  targetGroupId: string,
  side: Exclude<DropSide, 'center'>,
  newGroup: GroupNode,
  ids: TreeIds,
): LayoutNode {
  const path = pathTo(root, targetGroupId);
  if (path === null) {
    return root;
  }
  const target = nodeAt(root, path);
  if (target.kind !== 'group') {
    return root;
  }
  const direction = directionOf(side);
  const before = isBefore(side);

  if (path.length > 0) {
    const parentPath = path.slice(0, -1);
    const index = path[path.length - 1];
    const parent = nodeAt(root, parentPath);
    if (index === undefined || parent.kind !== 'split') {
      return root;
    }
    if (parent.direction === direction) {
      const insertAt = before ? index : index + 1;
      const children = [...parent.children];
      children.splice(insertAt, 0, newGroup);
      const ratios = [...parent.ratios];
      ratios.splice(insertAt, 0, INSERT_WEIGHT);
      const split: SplitNode = {
        ...parent,
        children,
        ratios: normalizeRatios(ratios),
      };
      return rebuildPath(root, parentPath, split);
    }
  }

  const children = before ? [newGroup, target] : [target, newGroup];
  const split: SplitNode = {
    kind: 'split',
    id: ids.split(),
    direction,
    children,
    ratios: normalizeRatios([INSERT_WEIGHT, INSERT_WEIGHT]),
  };
  return rebuildPath(root, path, split);
}

/**
 * 回收分屏：删除叶子，父节点只剩一个孩子时用该孩子替换父节点。
 *
 * 根被删空时新建一个空分屏（DD-0001 4.3.2 操作 2）。
 */
export function removeGroup(
  root: LayoutNode,
  groupId: string,
  ids: TreeIds,
): { readonly root: LayoutNode; readonly removedTabs: readonly string[] } {
  const path = pathTo(root, groupId);
  if (path === null) {
    return { root, removedTabs: [] };
  }
  const target = nodeAt(root, path);
  if (target.kind !== 'group') {
    return { root, removedTabs: [] };
  }
  const removedTabs = [...target.tabs];
  if (path.length === 0) {
    return { root: createGroup(ids.group()), removedTabs };
  }
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  const parent = nodeAt(root, parentPath);
  if (index === undefined || parent.kind !== 'split') {
    return { root, removedTabs: [] };
  }
  const children = parent.children.filter((_, position) => position !== index);
  const ratios = parent.ratios.filter((_, position) => position !== index);
  let replacement: LayoutNode;
  const only = children[0];
  if (children.length === 1 && only !== undefined) {
    replacement = only;
  } else {
    replacement = { ...parent, children, ratios: normalizeRatios(ratios) };
  }
  return { root: rebuildPath(root, parentPath, replacement), removedTabs };
}

/** 去掉一个标签后的激活标签：优先保留原激活项，否则取相邻项。 */
function activeAfterRemove(
  tabs: readonly string[],
  activeTab: string | null,
  removed: string,
  removedIndex: number,
): string | null {
  if (tabs.length === 0) {
    return null;
  }
  if (activeTab !== null && activeTab !== removed && tabs.includes(activeTab)) {
    return activeTab;
  }
  const fallbackIndex = Math.min(removedIndex, tabs.length - 1);
  return tabs[fallbackIndex] ?? tabs[0] ?? null;
}

/** 把标签插到指定位置，越界时夹到两端。 */
function insertAt(tabs: readonly string[], tabKey: string, index: number): string[] {
  const next = [...tabs];
  const target = Math.min(Math.max(index, 0), next.length);
  next.splice(target, 0, tabKey);
  return next;
}

/**
 * 移动标签：从原分屏移除并插入目标分屏。
 *
 * 原分屏变空即回收；同分屏内移动只调整顺序（DD-0001 4.3.2 操作 3）。
 */
export function moveTab(
  root: LayoutNode,
  tabKey: string,
  targetGroupId: string,
  index: number,
  ids: TreeIds,
): { readonly root: LayoutNode; readonly moved: boolean } {
  const source = findGroupOfTab(root, tabKey);
  if (source === null) {
    return { root, moved: false };
  }

  if (source.id === targetGroupId) {
    const originalIndex = source.tabs.indexOf(tabKey);
    const rest = source.tabs.filter((item) => item !== tabKey);
    // 传入序号是在原数组上算的；搬走自己后其右侧元素左移一位
    const adjust = originalIndex >= 0 && originalIndex < index ? index - 1 : index;
    const next = insertAt(rest, tabKey, adjust);
    const group: GroupNode = { ...source, tabs: next, activeTab: tabKey };
    return { root: updateGroup(root, source.id, () => group), moved: true };
  }

  const target = findGroup(root, targetGroupId);
  if (target === null) {
    return { root, moved: false };
  }

  const removedIndex = source.tabs.indexOf(tabKey);
  const rest = source.tabs.filter((item) => item !== tabKey);
  const detached: GroupNode = {
    ...source,
    tabs: rest,
    activeTab: activeAfterRemove(rest, source.activeTab, tabKey, removedIndex),
  };
  const withTarget = updateGroup(root, target.id, (group) => ({
    ...group,
    tabs: insertAt(group.tabs, tabKey, index),
    activeTab: tabKey,
  }));
  const withSource = updateGroup(withTarget, source.id, () => detached);
  if (detached.tabs.length > 0) {
    return { root: withSource, moved: true };
  }
  const recycled = removeGroup(withSource, source.id, ids);
  return { root: recycled.root, moved: true };
}

/**
 * 处理标签落点：中间并入标签条，边缘新建分屏承载该标签。
 *
 * 目标分屏只有一个标签且标签就来自该分屏时不做切分——空分屏会立刻被回收，
 * 结果与原地不动一致（FR-013）。
 */
export function dropTab(
  root: LayoutNode,
  tabKey: string,
  targetGroupId: string,
  side: DropSide,
  index: number,
  ids: TreeIds,
): { readonly root: LayoutNode; readonly moved: boolean } {
  if (side === 'center') {
    return moveTab(root, tabKey, targetGroupId, index, ids);
  }
  const source = findGroupOfTab(root, tabKey);
  if (source === null) {
    return { root, moved: false };
  }
  const target = findGroup(root, targetGroupId);
  if (target === null) {
    return { root, moved: false };
  }
  if (target.tabs.length === 0) {
    // 空分屏没有内容可被切分，直接并入，避免留下第二个空槽
    return moveTab(root, tabKey, targetGroupId, 0, ids);
  }
  if (source.id === targetGroupId && source.tabs.length === 1) {
    return { root, moved: false };
  }
  const removedIndex = source.tabs.indexOf(tabKey);
  const rest = source.tabs.filter((item) => item !== tabKey);
  const detached: GroupNode = {
    ...source,
    tabs: rest,
    activeTab: activeAfterRemove(rest, source.activeTab, tabKey, removedIndex),
  };
  const flattened = updateGroup(root, source.id, () => detached);
  const moved = createGroup(ids.group(), [tabKey]);
  const split = splitGroup(flattened, targetGroupId, side, moved, ids);
  if (detached.tabs.length > 0) {
    return { root: split, moved: true };
  }
  const recycled = removeGroup(split, source.id, ids);
  return { root: recycled.root, moved: true };
}

/** 关闭一个分屏内除指定标签外的全部标签，返回被移除的标签键。 */
export function closeOtherTabs(
  root: LayoutNode,
  groupId: string,
  keepTabKey: string,
): { readonly root: LayoutNode; readonly removedTabs: readonly string[] } {
  const group = findGroup(root, groupId);
  if (group === null) {
    return { root, removedTabs: [] };
  }
  const removedTabs = group.tabs.filter((key) => key !== keepTabKey);
  if (removedTabs.length === 0) {
    return { root, removedTabs: [] };
  }
  const next: GroupNode = { ...group, tabs: [keepTabKey], activeTab: keepTabKey };
  return { root: updateGroup(root, groupId, () => next), removedTabs };
}

/** 设置分屏的激活标签。 */
export function setActiveTab(
  root: LayoutNode,
  groupId: string,
  tabKey: string,
): LayoutNode {
  return updateGroup(root, groupId, (group) => {
    if (!group.tabs.includes(tabKey)) {
      return group;
    }
    return { ...group, activeTab: tabKey };
  });
}

/** 从分屏移除一个标签，激活标签按相邻补齐；分屏可能因此变空。 */
export function removeTab(root: LayoutNode, groupId: string, tabKey: string): LayoutNode {
  return updateGroup(root, groupId, (group) => {
    const removedIndex = group.tabs.indexOf(tabKey);
    if (removedIndex < 0) {
      return group;
    }
    const rest = group.tabs.filter((item) => item !== tabKey);
    return {
      ...group,
      tabs: rest,
      activeTab: activeAfterRemove(rest, group.activeTab, tabKey, removedIndex),
    };
  });
}

/** 往分屏追加一个标签并激活它。 */
export function addTab(root: LayoutNode, groupId: string, tabKey: string): LayoutNode {
  return updateGroup(root, groupId, (group) => ({
    ...group,
    tabs: insertAt(group.tabs, tabKey, group.tabs.length),
    activeTab: tabKey,
  }));
}

/** 设置切分比例；节点不存在时原样返回。 */
export function setSplitRatios(
  root: LayoutNode,
  splitId: string,
  ratios: readonly number[],
): LayoutNode {
  const path = pathTo(root, splitId);
  if (path === null) {
    return root;
  }
  const split = nodeAt(root, path);
  if (split.kind !== 'split') {
    return root;
  }
  const next: SplitNode = { ...split, ratios: normalizeRatios(ratios) };
  return rebuildPath(root, path, next);
}

/** 当前层比例均分。 */
export function equalizeSplit(root: LayoutNode, splitId: string): LayoutNode {
  const split = findSplit(root, splitId);
  if (split === null) {
    return root;
  }
  return setSplitRatios(root, splitId, equalizeRatios(split.children.length));
}

/**
 * 焦点循环：按深度优先顺序在分屏间前后移动，末位回到首位。
 *
 * 当前分屏已不存在时落到第一个分屏。
 */
export function nextGroupId(
  root: LayoutNode,
  currentId: string,
  step: 1 | -1,
): string | null {
  const ids = collectGroupIds(root);
  if (ids.length === 0) {
    return null;
  }
  const index = ids.indexOf(currentId);
  if (index < 0) {
    return ids[0] ?? null;
  }
  const size = ids.length;
  const nextIndex = (index + step + size) % size;
  return ids[nextIndex] ?? null;
}

/** 树形自检：`split` 至少两个孩子、比例数量匹配、标签引用存在。 */
export function isValidLayout(root: LayoutNode, exists: TabExists): boolean {
  const seen = new Set<string>();
  const stack: LayoutNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) {
      break;
    }
    if (seen.has(node.id)) {
      return false;
    }
    seen.add(node.id);
    if (node.kind === 'group') {
      if (node.activeTab !== null && !node.tabs.includes(node.activeTab)) {
        return false;
      }
      for (const tabKey of node.tabs) {
        if (!exists(tabKey)) {
          return false;
        }
      }
      continue;
    }
    if (node.children.length < 2 || node.ratios.length !== node.children.length) {
      return false;
    }
    for (const ratio of node.ratios) {
      if (!Number.isFinite(ratio)) {
        return false;
      }
    }
    for (const child of node.children) {
      stack.push(child);
    }
  }
  return true;
}

/**
 * 校验并修复：结构非法时整份重建为空分屏并写一条 warn（DD-0001 4.3.2 操作 7）。
 */
export function sanitizeLayout(
  root: LayoutNode,
  exists: TabExists,
  ids: TreeIds,
): LayoutNode {
  if (isValidLayout(root, exists)) {
    return root;
  }
  console.warn('[layout] 布局树结构非法，已重建为空分屏');
  return createGroup(ids.group());
}
