// 全局右键菜单模型：全应用同一时刻只允许一个菜单。
// Ref: TASK-0007 / FR-012、FR-013、DD-0001 4.3.2「标签右键菜单」
//
// 菜单内容在打开时构造，条目回调直接执行动作；定位、Esc、失焦与窗外点击
// 由宿主 `ContextMenu` 统一处理，调用方不再各自维护菜单状态。

import { create } from 'zustand';

/** 一条可点击的菜单项。 */
export interface MenuItem {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}

/** 菜单分隔线。 */
export interface MenuSeparator {
  readonly separator: true;
}

/** 菜单条目：动作或分隔线。 */
export type MenuEntry = MenuItem | MenuSeparator;

/** 当前打开的菜单。 */
export interface ContextMenuModel {
  readonly x: number;
  readonly y: number;
  readonly entries: readonly MenuEntry[];
}

interface ContextMenuState {
  readonly menu: ContextMenuModel | null;
  /** 打开菜单；已有菜单被整体替换，保证全局唯一 */
  readonly openMenu: (x: number, y: number, entries: readonly MenuEntry[]) => void;
  readonly closeMenu: () => void;
}

export const useMenuStore = create<ContextMenuState>()((set) => ({
  menu: null,
  openMenu: (x, y, entries) => {
    set({ menu: { x, y, entries } });
  },
  closeMenu: () => {
    set({ menu: null });
  },
}));
