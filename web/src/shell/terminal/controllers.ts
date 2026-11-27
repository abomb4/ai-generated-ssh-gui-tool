// 终端控制器登记：菜单栏与右键菜单执行终端类动作时，按标签取到当前挂载的终端。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.4
//
// 终端实例只在 `TerminalView` 内部持有，动作分发不能直接拿到；本模块是唯一的桥：
// 视图挂载时登记、卸载时注销，动作层按焦点分屏的激活标签取用。
// 登记表藏在模块内部，不导出，避免外部绕过登记直接改表。

import { useLayoutStore } from '../../stores/layout';
import { findGroup } from '../layout/tree';

/** 终端视图对外的动作入口。 */
export interface TerminalController {
  /** 复制选区并清除选区；无选区时什么都不做 */
  readonly copySelection: () => void;
  /** 读取剪贴板并粘贴到终端 */
  readonly paste: () => void;
  /** 选中当前屏与回滚区 */
  readonly selectAll: () => void;
  /** 清显示，不影响回滚上限 */
  readonly clear: () => void;
  /** 打开查找条并聚焦输入框 */
  readonly openFind: () => void;
  /** 聚焦终端输入区；查找条或命令面板关闭后回交焦点 */
  readonly focusInput: () => void;
  /** 当前是否存在选区 */
  readonly hasSelection: () => boolean;
}

/** 按标签键索引的控制器；同一标签重建终端时后登记者覆盖先登记者。 */
const CONTROLLERS = new Map<string, TerminalController>();

/**
 * 登记一个终端控制器。
 *
 * @param tabKey 标签键
 * @param controller 控制器实现
 * @returns 注销函数；组件卸载时必须调用
 */
export function registerTerminalController(
  tabKey: string,
  controller: TerminalController,
): () => void {
  CONTROLLERS.set(tabKey, controller);
  return () => {
    const current = CONTROLLERS.get(tabKey);
    if (current === controller) {
      CONTROLLERS.delete(tabKey);
    }
  };
}

/**
 * 取标签对应的控制器。
 *
 * @param tabKey 标签键
 * @returns 控制器；未挂载时为 `null`
 */
export function controllerForTab(tabKey: string): TerminalController | null {
  const controller = CONTROLLERS.get(tabKey);
  return controller ?? null;
}

/**
 * 焦点分屏的激活标签键。
 *
 * @returns 标签键；没有焦点分屏或分屏内没有标签时为 `null`
 */
export function focusedTabKey(): string | null {
  const state = useLayoutStore.getState();
  const group = findGroup(state.root, state.focusGroupId);
  if (group === null) {
    return null;
  }
  return group.activeTab;
}

/**
 * 焦点分屏里已挂载的终端。
 *
 * @returns 标签键与控制器；任一条件不满足时为 `null`
 */
export function focusedController(): {
  readonly tabKey: string;
  readonly controller: TerminalController;
} | null {
  const tabKey = focusedTabKey();
  if (tabKey === null) {
    return null;
  }
  const controller = controllerForTab(tabKey);
  if (controller === null) {
    return null;
  }
  return { tabKey, controller };
}

/**
 * 焦点终端是否有选区；供 `term.copy` 的启用条件使用。
 *
 * @returns 有选区为 `true`，未挂载或空选区为 `false`
 */
export function hasSelectionInFocus(): boolean {
  const focused = focusedController();
  return focused === null ? false : focused.controller.hasSelection();
}
