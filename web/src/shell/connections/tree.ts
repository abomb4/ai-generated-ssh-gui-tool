// 连接清单的分组树装配。
// Ref: TASK-0005 / DD-0001 4.3.5「连接清单」、3.4「集合顺序」
//
// 分组按 `(order, name)` 排序，连接按名称排序；搜索时后端已过滤，本函数只负责
// 把命中结果挂回分组，并给出每个分组的命中总数（含子孙）。

import type { ConnectionView } from '../../types/generated/ConnectionView';
import type { Group } from '../../types/generated/Group';

/** 一个分组的渲染节点。 */
export interface GroupNode {
  readonly group: Group;
  readonly children: GroupNode[];
  readonly connections: ConnectionView[];
  /** 本分组及子孙命中的连接数 */
  readonly total: number;
}

/** 分组树与根级连接。 */
export interface ConnectionTree {
  readonly roots: GroupNode[];
  readonly loose: ConnectionView[];
}

const ROOT_KEY = '\u0000root';

function parentKey(group: Group): string {
  return group.parent_id ?? ROOT_KEY;
}

function compareGroups(left: Group, right: Group): number {
  return left.order - right.order || left.name.localeCompare(right.name, 'zh-CN');
}

function compareRows(left: ConnectionView, right: ConnectionView): number {
  return left.order - right.order || left.name.localeCompare(right.name, 'zh-CN');
}

/** 把分组与连接视图装配成树。 */
export function buildConnectionTree(
  groups: readonly Group[],
  rows: readonly ConnectionView[],
): ConnectionTree {
  const childrenByParent = new Map<string, Group[]>();
  for (const group of groups) {
    const key = parentKey(group);
    const bucket = childrenByParent.get(key);
    if (bucket === undefined) {
      childrenByParent.set(key, [group]);
    } else {
      bucket.push(group);
    }
  }

  const rowsByGroup = new Map<string, ConnectionView[]>();
  const loose: ConnectionView[] = [];
  for (const row of rows) {
    if (row.group_id === null) {
      loose.push(row);
      continue;
    }
    const bucket = rowsByGroup.get(row.group_id);
    if (bucket === undefined) {
      rowsByGroup.set(row.group_id, [row]);
    } else {
      bucket.push(row);
    }
  }

  const build = (key: string): GroupNode[] => {
    const groupsHere = childrenByParent.get(key) ?? [];
    return groupsHere
      .slice()
      .sort(compareGroups)
      .map((group) => {
        const children = build(group.id);
        const connections = (rowsByGroup.get(group.id) ?? []).slice().sort(compareRows);
        const total =
          connections.length + children.reduce((sum, child) => sum + child.total, 0);
        return { group, children, connections, total };
      });
  };

  return { roots: build(ROOT_KEY), loose: loose.slice().sort(compareRows) };
}
