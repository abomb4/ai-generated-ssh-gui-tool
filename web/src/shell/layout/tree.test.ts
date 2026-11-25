// Ref: TASK-0007 / FR-013、DD-0001 4.3.2「布局树」
import { describe, expect, it } from 'vitest';

import {
  activeTabKeys,
  addTab,
  clampRatio,
  closeOtherTabs,
  collectGroupIds,
  countGroups,
  createGroup,
  dropTab,
  equalizeRatios,
  findGroup,
  findGroupOfTab,
  isValidLayout,
  moveTab,
  nextGroupId,
  normalizeRatios,
  pathTo,
  removeGroup,
  removeTab,
  resizeAdjacent,
  sanitizeLayout,
  setActiveTab,
  splitGroup,
} from './tree';
import type { GroupNode, LayoutNode, SplitNode, TreeIds } from './tree';

function makeIds(prefix: string): TreeIds {
  let groups = 0;
  let splits = 0;
  return {
    group: () => {
      groups += 1;
      return `${prefix}g${groups}`;
    },
    split: () => {
      splits += 1;
      return `${prefix}s${splits}`;
    },
  };
}

function asSplit(node: LayoutNode): SplitNode {
  if (node.kind !== 'split') {
    throw new Error('期望切分节点');
  }
  return node;
}

function asGroup(node: LayoutNode): GroupNode {
  if (node.kind !== 'group') {
    throw new Error('期望分屏节点');
  }
  return node;
}

function alwaysExists(): boolean {
  return true;
}

describe('布局树切分与回收', () => {
  it('shouldSplitIntoRowWhenSplittingRight', () => {
    const ids = makeIds('a');
    const root = splitGroup(createGroup('g1'), 'g1', 'right', createGroup('g2'), ids);
    const split = asSplit(root);
    expect(split.direction).toBe('row');
    expect(split.children.map((child) => child.id)).toEqual(['g1', 'g2']);
    expect(split.ratios).toEqual([0.5, 0.5]);
  });

  it('shouldNestSplitWhenParentDirectionDiffers', () => {
    const ids = makeIds('b');
    const first = splitGroup(createGroup('g1'), 'g1', 'right', createGroup('g2'), ids);
    const nested = splitGroup(first, 'g2', 'down', createGroup('g3'), ids);
    const root = asSplit(nested);
    expect(root.children).toHaveLength(2);
    const column = asSplit(root.children[1] as LayoutNode);
    expect(column.direction).toBe('column');
    expect(column.children.map((child) => child.id)).toEqual(['g2', 'g3']);
  });

  it('shouldInsertAdjacentWhenParentDirectionSame', () => {
    const ids = makeIds('c');
    const first = splitGroup(createGroup('g1'), 'g1', 'right', createGroup('g2'), ids);
    const second = splitGroup(first, 'g1', 'right', createGroup('g3'), ids);
    const root = asSplit(second);
    expect(root.children.map((child) => child.id)).toEqual(['g1', 'g3', 'g2']);
    expect(root.ratios).toHaveLength(3);
    const sum = root.ratios.reduce((total, value) => total + value, 0);
    expect(sum).toBeCloseTo(1, 6);
  });

  it('shouldInsertBeforeWhenSplittingLeft', () => {
    const ids = makeIds('d');
    const root = splitGroup(createGroup('g1'), 'g1', 'left', createGroup('g2'), ids);
    expect(asSplit(root).children.map((child) => child.id)).toEqual(['g2', 'g1']);
  });

  it('shouldCollapseParentWhenRemovingGroup', () => {
    const ids = makeIds('e');
    const first = splitGroup(createGroup('g1'), 'g1', 'right', createGroup('g2'), ids);
    const result = removeGroup(first, 'g2', ids);
    expect(result.removedTabs).toEqual([]);
    expect(asGroup(result.root).id).toBe('g1');
  });

  it('shouldReturnEmptyGroupWhenRemovingLastGroup', () => {
    const ids = makeIds('f');
    const result = removeGroup(createGroup('g1', ['t1']), 'g1', ids);
    expect(result.removedTabs).toEqual(['t1']);
    const group = asGroup(result.root);
    expect(group.tabs).toEqual([]);
    expect(group.activeTab).toBeNull();
    expect(group.id).not.toBe('g1');
  });

  it('shouldReportRemovedTabsWhenRemovingGroup', () => {
    const ids = makeIds('g');
    const tree = addTab(addTab(createGroup('g1'), 'g1', 't1'), 'g1', 't2');
    const result = removeGroup(tree, 'g1', ids);
    expect(result.removedTabs).toEqual(['t1', 't2']);
  });
});

describe('布局树标签操作', () => {
  it('shouldReorderWithinGroupAndKeepActive', () => {
    const ids = makeIds('h');
    const tree = addTab(addTab(addTab(createGroup('g1'), 'g1', 't1'), 'g1', 't2'), 'g1', 't3');
    const moved = moveTab(tree, 't1', 'g1', 3, ids);
    expect(moved.moved).toBe(true);
    const group = asGroup(moved.root);
    expect(group.tabs).toEqual(['t2', 't3', 't1']);
    expect(group.activeTab).toBe('t1');
  });

  it('shouldCompensateShiftWhenDraggingForward', () => {
    const ids = makeIds('h2');
    const tree = addTab(addTab(addTab(createGroup('g1'), 'g1', 't1'), 'g1', 't2'), 'g1', 't3');
    const moved = moveTab(tree, 't1', 'g1', 2, ids);
    expect(asGroup(moved.root).tabs).toEqual(['t2', 't1', 't3']);
  });

  it('shouldRecycleSourceGroupWhenLastTabMovesOut', () => {
    const ids = makeIds('i');
    const split = splitGroup(
      addTab(createGroup('g1'), 'g1', 't1'),
      'g1',
      'right',
      createGroup('g2', ['t2']),
      ids,
    );
    const moved = moveTab(split, 't2', 'g1', 0, ids);
    expect(moved.moved).toBe(true);
    const group = asGroup(moved.root);
    expect(group.id).toBe('g1');
    expect(group.tabs).toEqual(['t2', 't1']);
    expect(group.activeTab).toBe('t2');
  });

  it('shouldKeepSourceGroupWhenTabRemains', () => {
    const ids = makeIds('j');
    const split = splitGroup(
      createGroup('g1', ['t1', 't2']),
      'g1',
      'right',
      createGroup('g2'),
      ids,
    );
    const moved = moveTab(split, 't1', 'g2', 0, ids);
    const root = asSplit(moved.root);
    expect(asGroup(root.children[0] as LayoutNode).tabs).toEqual(['t2']);
    expect(asGroup(root.children[1] as LayoutNode).tabs).toEqual(['t1']);
  });

  it('shouldNotMoveWhenTabIsUnknown', () => {
    const ids = makeIds('k');
    const root = createGroup('g1');
    const moved = moveTab(root, 'missing', 'g1', 0, ids);
    expect(moved.moved).toBe(false);
    expect(moved.root).toBe(root);
  });

  it('shouldCloseOtherTabsInGroup', () => {
    const tree = addTab(addTab(createGroup('g1'), 'g1', 't1'), 'g1', 't2');
    const result = closeOtherTabs(tree, 'g1', 't2');
    expect(result.removedTabs).toEqual(['t1']);
    expect(asGroup(result.root).tabs).toEqual(['t2']);
  });

  it('shouldIgnoreUnknownTabWhenSettingActive', () => {
    const group = createGroup('g1', ['t1']);
    const root = setActiveTab(group, 'g1', 'nope');
    expect(asGroup(root).activeTab).toBe('t1');
  });

  it('shouldRemoveTabAndShiftActiveToNeighbour', () => {
    const tree = createGroup('g1', ['t1', 't2', 't3'], 't3');
    const root = removeTab(tree, 'g1', 't3');
    expect(asGroup(root).tabs).toEqual(['t1', 't2']);
    expect(asGroup(root).activeTab).toBe('t2');
  });
});

describe('布局树拖拽落点', () => {
  it('shouldMergeIntoStripWhenDroppingCenter', () => {
    const ids = makeIds('m');
    const split = splitGroup(
      createGroup('g1', ['t1']),
      'g1',
      'right',
      createGroup('g2'),
      ids,
    );
    const result = dropTab(split, 't1', 'g2', 'center', 0, ids);
    expect(result.moved).toBe(true);
    const group = asGroup(result.root);
    expect(group.id).toBe('g2');
    expect(group.tabs).toEqual(['t1']);
  });

  it('shouldCreateSplitWhenDroppingEdge', () => {
    const ids = makeIds('n');
    const split = splitGroup(
      createGroup('g1', ['t1', 't2']),
      'g1',
      'right',
      createGroup('g2', ['t0']),
      ids,
    );
    const result = dropTab(split, 't1', 'g2', 'right', 0, ids);
    expect(result.moved).toBe(true);
    const root = asSplit(result.root);
    expect(root.children).toHaveLength(3);
    expect(asGroup(root.children[2] as LayoutNode).tabs).toEqual(['t1']);
    expect(asGroup(root.children[0] as LayoutNode).tabs).toEqual(['t2']);
  });

  it('shouldMergeIntoEmptySplitInsteadOfSplittingIt', () => {
    const ids = makeIds('n2');
    const split = splitGroup(
      createGroup('g1', ['t1', 't2']),
      'g1',
      'right',
      createGroup('g2'),
      ids,
    );
    const result = dropTab(split, 't1', 'g2', 'left', 0, ids);
    expect(result.moved).toBe(true);
    const root = asSplit(result.root);
    expect(root.children).toHaveLength(2);
    expect(asGroup(root.children[1] as LayoutNode).tabs).toEqual(['t1']);
  });

  it('shouldNotSplitWhenOnlyTabDropsOnItsOwnEdge', () => {
    const ids = makeIds('o');
    const root = createGroup('g1', ['t1']);
    const result = dropTab(root, 't1', 'g1', 'left', 0, ids);
    expect(result.moved).toBe(false);
    expect(result.root).toBe(root);
  });
});

describe('布局树比例与焦点', () => {
  it('shouldClampRatioIntoBounds', () => {
    expect(clampRatio(0.05)).toBe(0.1);
    expect(clampRatio(2)).toBe(0.9);
    expect(clampRatio(Number.NaN)).toBe(0.1);
  });

  it('shouldNormalizeRatiosToUnitSum', () => {
    const ratios = normalizeRatios([5, 5]);
    expect(ratios).toEqual([0.5, 0.5]);
    const clamped = normalizeRatios([0.01, 0.99]);
    const sum = clamped.reduce((total, value) => total + value, 0);
    expect(sum).toBeCloseTo(1, 6);
    expect(clamped[0]).toBeCloseTo(0.1, 6);
  });

  it('shouldKeepSumWhenResizingAdjacentPair', () => {
    const next = resizeAdjacent([0.5, 0.5], 0, 0.3);
    expect(next[0]).toBeCloseTo(0.8, 6);
    expect(next[1]).toBeCloseTo(0.2, 6);
  });

  it('shouldClampWhenResizingBeyondBounds', () => {
    const next = resizeAdjacent([0.5, 0.5], 0, 5);
    expect(next[0]).toBeCloseTo(0.9, 6);
    expect(next[1]).toBeCloseTo(0.1, 6);
  });

  it('shouldEqualizeIntoEvenWeights', () => {
    expect(equalizeRatios(4)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(equalizeRatios(0)).toEqual([]);
  });

  it('shouldCycleFocusDepthFirst', () => {
    const ids = makeIds('p');
    const first = splitGroup(createGroup('g1'), 'g1', 'right', createGroup('g2'), ids);
    const tree = splitGroup(first, 'g2', 'down', createGroup('g3'), ids);
    expect(collectGroupIds(tree)).toEqual(['g1', 'g2', 'g3']);
    expect(nextGroupId(tree, 'g3', 1)).toBe('g1');
    expect(nextGroupId(tree, 'g1', -1)).toBe('g3');
    expect(nextGroupId(tree, 'missing', 1)).toBe('g1');
  });

  it('shouldTickActiveTabOfEachGroup', () => {
    const ids = makeIds('q');
    const tree = splitGroup(
      createGroup('g1', ['t1']),
      'g1',
      'right',
      createGroup('g2', ['t2', 't3']),
      ids,
    );
    const keys = activeTabKeys(tree);
    expect(keys.has('t1')).toBe(true);
    expect(keys.has('t2')).toBe(true);
    expect(keys.has('t3')).toBe(false);
  });
});

describe('布局树深嵌套与校验', () => {
  it('shouldKeepSplittingTwoHundredLevelsDeep', () => {
    const ids = makeIds('r');
    let root: LayoutNode = createGroup('g1');
    let deepest = 'g1';
    for (let index = 0; index < 200; index += 1) {
      const id = `deep-${index}`;
      const side = index % 2 === 0 ? 'right' : 'down';
      root = splitGroup(root, deepest, side, createGroup(id), ids);
      deepest = id;
    }
    root = splitGroup(root, deepest, 'right', createGroup('deep-final'), ids);
    expect(countGroups(root)).toBe(202);
    const path = pathTo(root, 'deep-final');
    expect(path).not.toBeNull();
    expect(path?.length).toBeGreaterThanOrEqual(200);
  });

  it('shouldFindGroupOfTabAcrossDepth', () => {
    const ids = makeIds('s');
    const first = splitGroup(createGroup('g1', ['t1']), 'g1', 'right', createGroup('g2'), ids);
    const tree = splitGroup(first, 'g2', 'down', createGroup('g3', ['t2']), ids);
    expect(findGroupOfTab(tree, 't2')?.id).toBe('g3');
    expect(findGroup(tree, 'g9')).toBeNull();
  });

  it('shouldRejectSplitWithSingleChild', () => {
    const broken: LayoutNode = {
      kind: 'split',
      id: 's1',
      direction: 'row',
      children: [createGroup('g1')],
      ratios: [1],
    };
    expect(isValidLayout(broken, alwaysExists)).toBe(false);
  });

  it('shouldRejectMismatchedRatios', () => {
    const broken: LayoutNode = {
      kind: 'split',
      id: 's1',
      direction: 'row',
      children: [createGroup('g1'), createGroup('g2')],
      ratios: [1],
    };
    expect(isValidLayout(broken, alwaysExists)).toBe(false);
  });

  it('shouldRejectMissingTabReference', () => {
    const tree = createGroup('g1', ['t1']);
    expect(isValidLayout(tree, alwaysExists)).toBe(true);
    expect(isValidLayout(tree, () => false)).toBe(false);
  });

  it('shouldRebuildEmptyGroupWhenLayoutInvalid', () => {
    const ids = makeIds('t');
    const broken = createGroup('g1', ['t1']);
    const fixed = sanitizeLayout(broken, () => false, ids);
    const group = asGroup(fixed);
    expect(group.tabs).toEqual([]);
    expect(group.id).not.toBe('g1');
  });
});
