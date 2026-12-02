// 工具栏右键菜单用例：分组键与分隔线位置。
// Ref: TASK-0028 / FR-026（右键菜单与「视图 › 工具栏」同源）

import { describe, expect, it } from 'vitest';

import { toolbarMenuEntries, toolbarMenuGroup } from './toolbar-menu';

describe('toolbarMenuGroup', () => {
  it('shouldGroupIntoVisibleLockAndDock', () => {
    expect(toolbarMenuGroup('view.toolbar-send')).toBe('visible');
    expect(toolbarMenuGroup('view.toolbar-quick')).toBe('visible');
    expect(toolbarMenuGroup('view.toolbar-lock')).toBe('lock');
    expect(toolbarMenuGroup('view.dock-top')).toBe('dock');
    expect(toolbarMenuGroup('view.dock-bottom')).toBe('dock');
  });
});

describe('toolbarMenuEntries', () => {
  it('shouldKeepRegistryOrderWithTwoSeparators', () => {
    const entries = toolbarMenuEntries();
    const actionIds = entries.flatMap((entry) => ('separator' in entry ? [] : [entry.actionId]));

    expect(actionIds).toEqual([
      'view.toolbar-send',
      'view.toolbar-quick',
      'view.toolbar-lock',
      'view.dock-top',
      'view.dock-bottom',
    ]);
    expect(entries).toHaveLength(7);
    const afterVisible = entries[2];
    const afterLock = entries[4];
    expect(afterVisible !== undefined && 'separator' in afterVisible).toBe(true);
    expect(afterLock !== undefined && 'separator' in afterLock).toBe(true);
  });
});
