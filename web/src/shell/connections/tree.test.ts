import { describe, expect, it } from 'vitest';

import type { ConnectionView } from '../../types/generated/ConnectionView';
import type { Group } from '../../types/generated/Group';
import { buildConnectionTree } from './tree';

function group(id: string, name: string, order: number, parentId: string | null): Group {
  return { id, name, parent_id: parentId, order, collapsed: false };
}

function view(id: string, name: string, groupId: string | null): ConnectionView {
  return {
    id,
    name,
    host: '10.0.0.1',
    port: 22,
    user: 'root',
    group_id: groupId,
    color: null,
    auth_kind: 'password',
    tunnel_count: 0,
    order: 0,
    updated_at: 0,
    last_used_at: null,
  };
}

describe('buildConnectionTree', () => {
  it('shouldCountDescendantConnectionsWhenGroupsAreNested', () => {
    const groups = [
      group('a', '生产', 0, null),
      group('b', '华东', 0, 'a'),
      group('c', '办公室', 1, null),
    ];
    const rows = [
      view('c1', 'web', 'a'),
      view('c2', 'db', 'b'),
      view('c3', 'nas', 'c'),
    ];

    const tree = buildConnectionTree(groups, rows);
    expect(tree.roots.map((node) => node.group.id)).toEqual(['a', 'c']);
    expect(tree.roots[0]?.total).toBe(2);
    expect(tree.roots[0]?.children[0]?.total).toBe(1);
    expect(tree.roots[1]?.total).toBe(1);
  });

  it('shouldSortSiblingsByOrderThenName', () => {
    const groups = [
      group('b', '乙', 1, null),
      group('a', '丙', 0, null),
      group('c', '甲', 0, null),
    ];
    const tree = buildConnectionTree(groups, []);
    expect(tree.roots.map((node) => node.group.name)).toEqual(['丙', '甲', '乙']);
  });

  it('shouldKeepLooseConnectionsOutsideGroups', () => {
    const tree = buildConnectionTree([], [view('c1', 'web', null)]);
    expect(tree.loose).toHaveLength(1);
    expect(tree.roots).toHaveLength(0);
  });

  it('shouldReportZeroTotalWhenFilteredRowsMissTheGroup', () => {
    const groups = [group('a', '生产', 0, null)];
    const tree = buildConnectionTree(groups, []);
    expect(tree.roots[0]?.total).toBe(0);
  });
});
