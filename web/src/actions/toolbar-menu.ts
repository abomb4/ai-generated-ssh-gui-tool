// 工具栏右键菜单：由注册表的 `view › toolbar` 子菜单派生，与菜单栏同源。
// Ref: TASK-0028 / FR-026、DD-0001 4.3.5「工具栏」
//
// 条目集合、标题、勾选与置灰全部取注册表，不维护第二份清单；
// 这里只补显示分组：显示勾选、锁定、停靠三组之间留分隔线。

import { submenuItems } from './menu';
import { t } from '../locales';
import type { MenuEntry } from '../shell/menu/menu';

/**
 * 菜单分组：按动作标识前缀归组，不另维护条目清单。
 *
 * @param actionId 动作标识
 * @returns `visible`（显示勾选）、`lock`（锁定）或 `dock`（停靠）
 */
export function toolbarMenuGroup(actionId: string): string {
  if (actionId.startsWith('view.dock-')) {
    return 'dock';
  }
  if (actionId === 'view.toolbar-lock') {
    return 'lock';
  }
  return 'visible';
}

/**
 * 生成工具栏右键条目。
 *
 * @returns 注册表顺序的五条；三组之间保留分隔线
 */
export function toolbarMenuEntries(): MenuEntry[] {
  const entries: MenuEntry[] = [];
  let currentGroup = '';
  for (const item of submenuItems('toolbar')) {
    const group = toolbarMenuGroup(item.actionId);
    if (currentGroup !== '' && group !== currentGroup) {
      entries.push({ separator: true });
    }
    currentGroup = group;
    entries.push({
      actionId: item.actionId,
      label: t(item.titleKey),
      checked: item.checked,
      disabled: !item.available,
    });
  }
  return entries;
}
