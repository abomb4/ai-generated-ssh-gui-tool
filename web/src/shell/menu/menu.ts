// 全局右键菜单模型：全应用同一时刻只允许一个菜单。
// Ref: TASK-0007 / FR-012；TASK-0018 / FR-034、FR-038 改为动作标识驱动
//
// 条目只携带动作标识与显示信息，回调统一走 `actions/invoke.ts`，因此右键菜单
// 与菜单栏、命令面板取同一份动作清单。定位、Esc、失焦与窗外点击由宿主
// `ContextMenu` 统一处理，调用方不再各自维护菜单状态。

import { create } from 'zustand';

import { invokeAction } from '../../actions/invoke';
import type { ActionInvocationContext } from '../../actions/invoke';

/** 一条动作菜单项。 */
export interface ActionMenuEntry {
  /** 动作标识；点选时按它分发 */
  readonly actionId: string;
  /** 显示文本，已本地化 */
  readonly label: string;
  /** 右侧快捷键提示；空串表示不显示 */
  readonly hint?: string;
  /** 勾选态；`null` 或未给出表示没有勾选语义 */
  readonly checked?: boolean | null;
  /** 是否置灰 */
  readonly disabled?: boolean;
}

/** 菜单分隔线。 */
export interface MenuSeparator {
  readonly separator: true;
}

/** 菜单条目：动作或分隔线。 */
export type MenuEntry = ActionMenuEntry | MenuSeparator;

/** 当前打开的菜单。 */
export interface ContextMenuModel {
  readonly x: number;
  readonly y: number;
  readonly entries: readonly MenuEntry[];
  /** 点选条目时携带的目标 */
  readonly context: ActionInvocationContext;
}

interface ContextMenuState {
  readonly menu: ContextMenuModel | null;
  /** 打开菜单；已有菜单被整体替换，保证全局唯一 */
  readonly openMenu: (
    x: number,
    y: number,
    entries: readonly MenuEntry[],
    context?: ActionInvocationContext,
  ) => void;
  readonly closeMenu: () => void;
  /** 点选一条动作：先关闭菜单，再按动作标识分发 */
  readonly selectEntry: (entry: ActionMenuEntry) => void;
}

export const useMenuStore = create<ContextMenuState>()((set, get) => ({
  menu: null,
  openMenu: (x, y, entries, context = {}) => {
    set({ menu: { x, y, entries, context } });
  },
  closeMenu: () => {
    set({ menu: null });
  },
  selectEntry: (entry) => {
    const menu = get().menu;
    set({ menu: null });
    if (menu === null) {
      return;
    }
    invokeAction(entry.actionId, menu.context);
  },
}));
