// 动作执行分发：菜单栏与右键菜单点选后，按动作标识执行。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.4
// Ref: TASK-0021 / FR-028、FR-029（命令面板打开；对话框打开期间不抢占焦点）
// Ref: TASK-0023 / FR-035（三面板显隐与视图切换）
// Ref: TASK-0024 / FR-025、FR-038（快捷命令入口；对话框判空改读状态，见 RV-0011 R-002）
// Ref: TASK-0028 / FR-026（工具栏显隐、锁定与停靠）
//
// 一个动作只有一处实现；入口（菜单、右键、后续的命令面板与快捷键）只给动作标识。
// 目前落地的能力限于标签、分屏、终端与连接库的既有命令，其余动作在渲染层置灰，
// 由承接切片接线后从这里补 handler——见实现计划的遗留台账。

import { getCurrentWindow } from '@tauri-apps/api/window';

import { describeError } from '../ipc/errors';
import { connDelete, connDuplicate, groupDelete } from '../ipc/gateway';
import { t } from '../locales';
import { PANEL_CLOSE_VIEW_ACTION, PANEL_MOVE_VIEW_ACTIONS } from './panel-menu';
import {
  TEXT_COPY_ACTION,
  TEXT_CUT_ACTION,
  TEXT_PASTE_ACTION,
  TEXT_SELECT_ALL_ACTION,
} from './text-menu';
import { copyOrCutField, pasteField, selectAllField } from './text-edit';
import type { TextField } from './text-edit';
import { findGroup, nodeAt, pathTo } from '../shell/layout/tree';
import type { SplitSide } from '../stores/layout';
import { useConnectionsStore } from '../stores/connections';
import { useLayoutStore } from '../stores/layout';
import { usePanelStore } from '../stores/panels';
import type { PanelId, ViewId } from '../stores/panels';
import { useSessionsStore } from '../stores/sessions';
import { useToastStore } from '../stores/toasts';
import { useUiStore } from '../stores/ui';
import { confirmThen } from '../shell/ui/confirm-window';
import {
  controllerForTab,
  focusedController,
  focusedTabKey,
} from '../shell/terminal/controllers';
import type { TerminalController } from '../shell/terminal/controllers';

/** 调用动作时的目标；缺省字段按焦点分屏与焦点标签补齐。 */
export interface ActionInvocationContext {
  /** 被点选的标签键；标签右键与终端右键会带上 */
  readonly tabKey?: string;
  /** 被点选的分屏标识；分屏右键与连接分组右键会带上 */
  readonly groupId?: string;
  /** 被点选的连接标识；连接右键会带上 */
  readonly connectionId?: string;
  /** 被右键的面板视图；面板页签右键会带上 */
  readonly view?: ViewId;
  /** 该视图所在面板；面板页签右键会带上 */
  readonly panel?: PanelId;
  /** 被右键的文本控件；文本编辑菜单会带上 */
  readonly textField?: HTMLTextAreaElement | HTMLInputElement;
}

/** 一条动作的处理函数；返回 `false` 表示目标缺失、未执行。 */
type ActionHandler = (context: ActionInvocationContext) => boolean;

/** 目标标签键：优先用调用方给的，其次取焦点标签。 */
function resolveTabKey(context: ActionInvocationContext): string | null {
  if (context.tabKey !== undefined) {
    return context.tabKey;
  }
  return focusedTabKey();
}

/** 目标分屏标识：优先用调用方给的，其次取焦点分屏。 */
function resolveGroupId(context: ActionInvocationContext): string {
  if (context.groupId !== undefined) {
    return context.groupId;
  }
  return useLayoutStore.getState().focusGroupId;
}

/** 目标终端控制器：优先按调用方给的标签取，其次取焦点终端。 */
function resolveController(context: ActionInvocationContext): TerminalController | null {
  if (context.tabKey !== undefined) {
    return controllerForTab(context.tabKey);
  }
  const focused = focusedController();
  return focused === null ? null : focused.controller;
}

/**
 * 是否已有应用级对话框打开。
 *
 * 依据 `ui` 切片判断而非 DOM：命令面板会先关闭自身再执行条目，
 * 用 DOM 会把刚关闭的面板算作仍打开的对话框。
 *
 * @returns 任一对话框打开即为 `true`
 */
function dialogOpen(): boolean {
  const ui = useUiStore.getState();
  if (ui.connectionEditor !== null || ui.groupDialog !== null || ui.paletteOpen) {
    return true;
  }
  return ui.keysDialogOpen || ui.snippetsOpen;
}

/** 关闭当前窗口；关闭确认由窗口关闭守卫统一处理，失败时提示而不是静默。 */
function closeWindow(): boolean {
  const reportFailure = (cause: unknown): void => {
    useToastStore.getState().push(describeError(cause, t));
  };
  try {
    void getCurrentWindow().close().catch(reportFailure);
  } catch (cause: unknown) {
    reportFailure(cause);
  }
  return true;
}

/** 在分屏内按方向移动激活标签。 */
function stepTab(step: 1 | -1, context: ActionInvocationContext): boolean {
  const layout = useLayoutStore.getState();
  const group = findGroup(layout.root, resolveGroupId(context));
  if (group === null) {
    return false;
  }
  const total = group.tabs.length;
  if (total === 0) {
    return false;
  }
  const current = group.activeTab === null ? 0 : group.tabs.indexOf(group.activeTab);
  const start = current < 0 ? 0 : current;
  const index = (start + step + total) % total;
  const nextKey = group.tabs[index];
  if (nextKey === undefined) {
    return false;
  }
  layout.activateTab(group.id, nextKey);
  return true;
}

/** 四个分屏方向的动作；先聚焦被右键的分屏，再按焦点切分。 */
function splitAround(side: SplitSide, context: ActionInvocationContext): boolean {
  const layout = useLayoutStore.getState();
  layout.focus(resolveGroupId(context));
  layout.splitWithCopy(side);
  return true;
}

/** 均分当前分屏所在的那一层。 */
function equalizeParent(context: ActionInvocationContext): boolean {
  const layout = useLayoutStore.getState();
  const groupId = resolveGroupId(context);
  const path = pathTo(layout.root, groupId);
  if (path === null || path.length === 0) {
    return false;
  }
  const parent = nodeAt(layout.root, path.slice(0, -1));
  if (parent.kind !== 'split') {
    return false;
  }
  layout.equalize(parent.id);
  return true;
}

/** 复制一条连接，成功后提示；刷新由 `conn:changed` 事件触发。 */
async function duplicateConnection(connectionId: string): Promise<void> {
  try {
    await connDuplicate(connectionId);
    useToastStore.getState().push(t('toast.duplicated'));
  } catch (cause: unknown) {
    useToastStore.getState().push(describeError(cause, t));
  }
}

/** 删除一条连接：先取名称用于确认文案，再走统一确认。 */
function requestDeleteConnection(connectionId: string): boolean {
  const row = useConnectionsStore.getState().all.find((item) => item.id === connectionId);
  if (row === undefined) {
    return false;
  }
  void confirmThen(
    {
      title: t('dialog.delete.title'),
      message: `${row.name}：${t('dialog.delete.message')}`,
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
    },
    async () => {
      await connDelete(connectionId, true);
      useToastStore.getState().push(t('toast.deleted'));
    },
    (cause: unknown) => {
      useToastStore.getState().push(describeError(cause, t));
    },
  );
  return true;
}

/** 显示并激活一个面板视图；面板隐藏时一并显示。 */
function showPanelView(view: ViewId): boolean {
  usePanelStore.getState().showView(view);
  return true;
}

/** 移动面板视图到目标面板；参数来自页签右键菜单。 */
function movePanelView(context: ActionInvocationContext, target: PanelId): boolean {
  if (context.view === undefined) {
    return false;
  }
  usePanelStore.getState().moveView(context.view, target);
  return true;
}

/** 关闭一个面板视图；视图本身仍可用 `view.show-*` 恢复。 */
function closePanelView(context: ActionInvocationContext): boolean {
  if (context.view === undefined) {
    return false;
  }
  usePanelStore.getState().closeView(context.view);
  return true;
}

/** 显示或隐藏一块面板；无视图的面板保持隐藏。 */
function togglePanel(panel: PanelId): boolean {
  usePanelStore.getState().togglePanel(panel);
  return true;
}

/** 删除一个分组：子项上移，不级联删除。 */
function requestDeleteGroup(groupId: string): boolean {
  const group = useConnectionsStore.getState().groups.find((item) => item.id === groupId);
  if (group === undefined) {
    return false;
  }
  void confirmThen(
    {
      title: t('dialog.deleteGroup.title'),
      message: `${group.name}：${t('dialog.deleteGroup.message')}`,
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
    },
    async () => {
      await groupDelete(groupId);
      useToastStore.getState().push(t('toast.deleted'));
    },
    (cause: unknown) => {
      useToastStore.getState().push(describeError(cause, t));
    },
  );
  return true;
}

/**
 * 对上下文里的文本控件执行一次编辑操作。
 *
 * @param context 动作上下文；文本菜单会带上目标控件
 * @param action 具体编辑操作
 * @returns 目标缺失时返回 `false`
 */
function withTextField(
  context: ActionInvocationContext,
  action: (field: TextField) => boolean,
): boolean {
  const field = context.textField;
  if (field === undefined) {
    return false;
  }
  return action(field);
}

/** 已接线的动作；不在表内的动作在渲染层置灰。 */
const HANDLERS: ReadonlyMap<string, ActionHandler> = new Map<string, ActionHandler>([
  ['app.quit', () => closeWindow()],
  [
    'app.command-palette',
    () => {
      if (dialogOpen()) {
        return false;
      }
      useUiStore.getState().openPalette();
      return true;
    },
  ],
  ['win.close-window', () => closeWindow()],
  [
    'help.keys',
    () => {
      if (dialogOpen()) {
        return false;
      }
      useUiStore.getState().openKeysDialog();
      return true;
    },
  ],

  [
    'session.close-tab',
    (context) => {
      const tabKey = resolveTabKey(context);
      if (tabKey === null) {
        return false;
      }
      useLayoutStore.getState().closeTab(tabKey);
      return true;
    },
  ],
  [
    'session.close-other-tabs',
    (context) => {
      const tabKey = resolveTabKey(context);
      if (tabKey === null) {
        return false;
      }
      useLayoutStore.getState().closeOtherTabs(resolveGroupId(context), tabKey);
      return true;
    },
  ],
  [
    'session.rename-tab',
    (context) => {
      const tabKey = resolveTabKey(context);
      if (tabKey === null) {
        return false;
      }
      useUiStore.getState().beginRenameTab(tabKey);
      return true;
    },
  ],
  [
    'session.reconnect',
    (context) => {
      const tabKey = resolveTabKey(context);
      if (tabKey === null) {
        return false;
      }
      useSessionsStore.getState().reconnect(tabKey);
      return true;
    },
  ],
  ['session.next-tab', (context) => stepTab(1, context)],
  ['session.prev-tab', (context) => stepTab(-1, context)],

  [
    'term.copy',
    (context) => {
      const controller = resolveController(context);
      if (controller === null) {
        return false;
      }
      controller.copySelection();
      return true;
    },
  ],
  [
    'term.paste',
    (context) => {
      const controller = resolveController(context);
      if (controller === null) {
        return false;
      }
      controller.paste();
      return true;
    },
  ],
  [
    'term.find',
    (context) => {
      const controller = resolveController(context);
      if (controller === null) {
        return false;
      }
      controller.openFind();
      return true;
    },
  ],
  [
    'term.clear',
    (context) => {
      const controller = resolveController(context);
      if (controller === null) {
        return false;
      }
      controller.clear();
      return true;
    },
  ],
  [
    'term.select-all',
    (context) => {
      const controller = resolveController(context);
      if (controller === null) {
        return false;
      }
      controller.selectAll();
      return true;
    },
  ],

  ['split.left', (context) => splitAround('left', context)],
  ['split.right', (context) => splitAround('right', context)],
  ['split.up', (context) => splitAround('up', context)],
  ['split.down', (context) => splitAround('down', context)],
  [
    'split.close',
    (context) => {
      useLayoutStore.getState().closeGroup(resolveGroupId(context));
      return true;
    },
  ],
  [
    'split.next-focus',
    () => {
      useLayoutStore.getState().stepFocus(1);
      return true;
    },
  ],
  [
    'split.prev-focus',
    () => {
      useLayoutStore.getState().stepFocus(-1);
      return true;
    },
  ],
  ['split.equalize', (context) => equalizeParent(context)],

  [
    'conn.new',
    (context) => {
      useUiStore.getState().openConnectionEditor({ kind: 'new', groupId: context.groupId ?? null });
      return true;
    },
  ],
  [
    'conn.edit',
    (context) => {
      if (context.connectionId === undefined) {
        return false;
      }
      useUiStore.getState().openConnectionEditor({ kind: 'edit', id: context.connectionId });
      return true;
    },
  ],
  [
    'conn.duplicate',
    (context) => {
      if (context.connectionId === undefined) {
        return false;
      }
      void duplicateConnection(context.connectionId);
      return true;
    },
  ],
  [
    'conn.delete',
    (context) => {
      if (context.connectionId === undefined) {
        return false;
      }
      return requestDeleteConnection(context.connectionId);
    },
  ],
  [
    'conn.new-group',
    (context) => {
      useUiStore.getState().openGroupDialog({ mode: 'create', parentId: context.groupId ?? null });
      return true;
    },
  ],
  [
    'conn.rename-group',
    (context) => {
      if (context.groupId === undefined) {
        return false;
      }
      const group = useConnectionsStore.getState().groups.find((item) => item.id === context.groupId);
      if (group === undefined) {
        return false;
      }
      useUiStore.getState().openGroupDialog({ mode: 'rename', group });
      return true;
    },
  ],
  [
    'conn.delete-group',
    (context) => {
      if (context.groupId === undefined) {
        return false;
      }
      return requestDeleteGroup(context.groupId);
    },
  ],

  ['view.layout-left', () => togglePanel('left')],
  ['view.layout-bottom', () => togglePanel('bottom')],
  ['view.layout-right', () => togglePanel('right')],
  ['view.show-connections', () => showPanelView('connections')],
  ['view.show-sessions', () => showPanelView('sessions')],
  ['view.show-files', () => showPanelView('files')],
  ['view.show-sendlog', () => showPanelView('sendlog')],
  ['view.show-transfers', () => showPanelView('transfers')],
  ['view.show-notices', () => showPanelView('notices')],
  [
    'view.toolbar-send',
    () => {
      usePanelStore.getState().toggleToolbar('send');
      return true;
    },
  ],
  [
    'view.toolbar-quick',
    () => {
      usePanelStore.getState().toggleToolbar('quick');
      return true;
    },
  ],
  [
    'view.toolbar-lock',
    () => {
      usePanelStore.getState().toggleToolbarLock();
      return true;
    },
  ],
  [
    'view.dock-top',
    () => {
      usePanelStore.getState().setToolbarDock('top');
      return true;
    },
  ],
  [
    'view.dock-bottom',
    () => {
      usePanelStore.getState().setToolbarDock('bottom');
      return true;
    },
  ],

  // 面板页签右键：参数化操作，不属于动作注册表（DD-0001 4.3.5）
  [PANEL_MOVE_VIEW_ACTIONS.left, (context) => movePanelView(context, 'left')],
  [PANEL_MOVE_VIEW_ACTIONS.right, (context) => movePanelView(context, 'right')],
  [PANEL_MOVE_VIEW_ACTIONS.bottom, (context) => movePanelView(context, 'bottom')],
  [PANEL_CLOSE_VIEW_ACTION, (context) => closePanelView(context)],

  // 文本输入右键：参数化操作，目标控件由菜单上下文传入（DD-0001 4.3.5）
  [TEXT_COPY_ACTION, (context) => withTextField(context, (field) => copyOrCutField(field, false))],
  [TEXT_CUT_ACTION, (context) => withTextField(context, (field) => copyOrCutField(field, true))],
  [TEXT_PASTE_ACTION, (context) => withTextField(context, (field) => pasteField(field))],
  [TEXT_SELECT_ALL_ACTION, (context) => withTextField(context, (field) => selectAllField(field))],

  [
    'app.quick-commands',
    () => {
      if (dialogOpen()) {
        return false;
      }
      useUiStore.getState().openSnippets();
      return true;
    },
  ],
]);

/**
 * 动作是否已接线。
 *
 * @param actionId 动作标识
 * @returns 已有处理器为 `true`
 */
export function isActionWired(actionId: string): boolean {
  return HANDLERS.has(actionId);
}

/**
 * 执行一条动作。
 *
 * @param actionId 动作标识
 * @param context 调用目标；缺省按焦点补齐
 * @returns 已执行返回 `true`；无处理器或目标缺失返回 `false`，由调用方决定是否提示
 */
export function invokeAction(actionId: string, context: ActionInvocationContext = {}): boolean {
  const handler = HANDLERS.get(actionId);
  if (handler === undefined) {
    return false;
  }
  return handler(context);
}
