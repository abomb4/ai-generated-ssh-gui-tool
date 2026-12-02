// 动作注册表：73 条动作的声明、动作域到菜单的映射与声明级校验。
// Ref: TASK-0017 / FR-034、FR-038、DD-0001 4.3.4
// Ref: TASK-0018 / FR-038（`contexts` 右键归属、`term.copy` 启用条件、退出顺序）
// Ref: TASK-0023 / FR-035（面板显隐与视图切换的菜单勾选态）
// Ref: TASK-0024 / FR-025、FR-038（快捷命令管理入口与面板页签右键目标）
//
// 这里是动作清单的唯一来源：菜单、右键菜单、命令面板与快捷键都从本文件取数据，
// 不各自维护条目。动作标识发布后只增不改；标题键统一为 `action.<动作 ID>`。
// 某动作出现在哪些右键菜单里也只在本文件声明——`contexts` 是成员，菜单模型只负责排序。
//
// 启用条件只实现当前状态切片能判定的部分：焦点、选区、面板与工具栏状态
// 分别在 PU-016 与 S7 落地后接入。

import { collectGroups, findGroup } from '../shell/layout/tree';
import type { GroupNode } from '../shell/layout/tree';
import { hasSelectionInFocus } from '../shell/terminal/controllers';
import { hasMessage } from '../locales';
import { useLayoutStore } from '../stores/layout';
import { isViewActive, usePanelStore } from '../stores/panels';
import type { PanelId, ToolbarDock, ToolbarId, ViewId } from '../stores/panels';
import { usePrefsStore } from '../stores/prefs';
import { useSessionsStore } from '../stores/sessions';
import type { SessionTab } from '../stores/sessions';
import type { ThemeMode } from '../types/generated/ThemeMode';

/** 动作域；动作标识的前缀必须与所属域一致。 */
export type ActionDomain =
  | 'app'
  | 'win'
  | 'session'
  | 'term'
  | 'view'
  | 'split'
  | 'conn'
  | 'sftp'
  | 'tun'
  | 'pref'
  | 'cfg'
  | 'help';

/** 动作作用域；判定规则见 `DD-0001` 4.3.5。 */
export type ActionScope = 'global' | 'window' | 'terminal' | 'panel';

/** 一级菜单标识。 */
export type MenuId = 'file' | 'edit' | 'view' | 'session' | 'window' | 'help';

/** 二级子菜单标识。 */
export type SubmenuId = 'tabs' | 'panels' | 'toolbar' | 'theme' | 'zoom' | 'split' | 'encoding' | 'transfer';

/**
 * 右键菜单的目标类型。
 *
 * 标签、分屏、终端、连接行、分组行与面板页签已落地；`file` 为 S8 的文件列表预置。
 * `panel-tab` 的成员是参数化操作（移动 / 关闭视图），不注册为动作，见 `actions/panel-menu.ts`。
 */
export type ContextTarget =
  | 'tab'
  | 'split'
  | 'terminal'
  | 'connection'
  | 'group'
  | 'panel-tab'
  | 'file';

/** 组合键按平台注入时使用的平台分组。 */
export type PlatformId = 'windows' | 'macos' | 'linux';

/** 动作在菜单中的位置；`submenu` 为 `null` 表示直接挂在一级菜单下。 */
export interface ActionMenuPlacement {
  readonly menu: MenuId;
  readonly submenu: SubmenuId | null;
}

/** 平台各自的出厂键位。 */
export type PlatformCombos = Readonly<Record<PlatformId, readonly string[]>>;

/** 一条动作的声明。 */
export interface ActionDescriptor {
  /** 动作标识，形如 `域名.动作名` */
  readonly id: string;
  /** 动作域，取 `id` 的前缀 */
  readonly domain: ActionDomain;
  /** 标题文案键，恒为 `action.<动作 ID>` */
  readonly titleKey: string;
  /** 菜单位置；`null` 表示只在右键菜单或命令面板出现 */
  readonly menu: ActionMenuPlacement | null;
  /** 出现在哪些右键菜单里；空数组表示只在菜单栏或命令面板出现 */
  readonly contexts: readonly ContextTarget[];
  /** 作用域 */
  readonly scope: ActionScope;
  /** 出厂键位；与 `platformCombos` 二选一 */
  readonly defaultCombos: readonly string[];
  /** 按平台注入的出厂键位；无平台差异时为 `null` */
  readonly platformCombos: PlatformCombos | null;
  /** 启用条件；`null` 表示始终可用 */
  readonly enabledWhen: (() => boolean) | null;
  /** 勾选条件；`null` 表示没有勾选语义 */
  readonly checkedWhen: (() => boolean) | null;
}

/** 声明动作时可省略的字段由工厂补齐，避免 72 条声明重复写默认值。 */
interface ActionInput {
  readonly id: string;
  readonly domain: ActionDomain;
  readonly scope: ActionScope;
  readonly menu: ActionMenuPlacement | null;
  readonly contexts?: readonly ContextTarget[];
  readonly defaultCombos?: readonly string[];
  readonly platformCombos?: PlatformCombos;
  readonly enabledWhen?: () => boolean;
  readonly checkedWhen?: () => boolean;
}

/** 六个一级菜单的固定顺序，见 `DD-0001` 4.2.2。 */
export const MENU_ORDER: readonly MenuId[] = ['file', 'edit', 'view', 'session', 'window', 'help'];

/** 单个动作允许的组合键上限，见 FR-032。 */
export const MAX_COMBOS_PER_ACTION = 4;

/** 界面缩放的上下界与默认值，见 FR-040。 */
const ZOOM_MIN = 80;
const ZOOM_MAX = 150;
const ZOOM_DEFAULT = 100;

/** 出厂绑定允许不带修饰键的主键：`F1` 至 `F12`，见 `DD-0001` 4.3.4「按键解析顺序」第 5 条。 */
const DEFAULT_FUNCTION_KEY_PATTERN = /^F([1-9]|1[0-2])$/;

/** 修饰键的规范顺序；解析与比较都按这一顺序。 */
const MODIFIER_ORDER: readonly string[] = ['Ctrl', 'Alt', 'Shift', 'Meta'];

/** 出厂绑定里唯一允许的裸 `Ctrl` 组合：按「动作 + 组合」豁免，见 FR-033。 */
const BARE_CTRL_EXCEPTION: Readonly<{ id: string; combo: string }> = {
  id: 'term.copy',
  combo: 'Ctrl+C',
};

/** 校验时遍历的平台。 */
const ALL_PLATFORMS: readonly PlatformId[] = ['windows', 'macos', 'linux'];

/** 声明一条动作，补齐省略字段。 */
function action(input: ActionInput): ActionDescriptor {
  return {
    id: input.id,
    domain: input.domain,
    titleKey: `action.${input.id}`,
    menu: input.menu,
    contexts: input.contexts ?? [],
    scope: input.scope,
    defaultCombos: input.defaultCombos ?? [],
    platformCombos: input.platformCombos ?? null,
    enabledWhen: input.enabledWhen ?? null,
    checkedWhen: input.checkedWhen ?? null,
  };
}

/** 构造菜单位置。 */
function inMenu(menu: MenuId, submenu: SubmenuId | null = null): ActionMenuPlacement {
  return { menu, submenu };
}

/** 面板是否可见；`view.layout-*` 的勾选态。 */
function panelVisible(panel: PanelId): boolean {
  return usePanelStore.getState()[panel].visible;
}

/** 视图是否为可见面板的激活视图；`view.show-*` 的勾选态。 */
function viewActive(view: ViewId): boolean {
  return isViewActive(usePanelStore.getState(), view);
}

/** 一条工具栏是否显示；`view.toolbar-send/quick` 的勾选态。 */
function toolbarShown(id: ToolbarId): boolean {
  return usePanelStore.getState().toolbar.visible[id];
}

/** 至少一条工具栏显示；锁定与停靠动作的启用条件。 */
function anyToolbarShown(): boolean {
  const visible = usePanelStore.getState().toolbar.visible;
  return visible.send || visible.quick;
}

/** 工具栏是否锁定；`view.toolbar-lock` 的勾选态。 */
function toolbarLocked(): boolean {
  return usePanelStore.getState().toolbar.locked;
}

/** 工具栏是否停靠在指定边；`view.dock-*` 的勾选态。 */
function toolbarDocked(dock: ToolbarDock): boolean {
  return usePanelStore.getState().toolbar.dock === dock;
}

/** 当前窗口的焦点分屏；布局尚未建好时为 `null`。 */
function focusGroup(): GroupNode | null {
  const state = useLayoutStore.getState();
  return findGroup(state.root, state.focusGroupId);
}

/** 焦点分屏的激活标签；没有标签时为 `null`。 */
function focusTab(): SessionTab | null {
  const group = focusGroup();
  if (group === null) {
    return null;
  }
  const tabKey = group.activeTab;
  if (tabKey === null) {
    return null;
  }
  const tabs = useSessionsStore.getState().tabs;
  const found = tabs.find((tab) => tab.key === tabKey);
  return found ?? null;
}

/** 焦点分屏是否有激活标签。 */
function hasActiveTab(): boolean {
  const group = focusGroup();
  if (group === null) {
    return false;
  }
  return group.activeTab !== null;
}

/** 焦点分屏内的标签数。 */
function focusTabCount(): number {
  const group = focusGroup();
  if (group === null) {
    return 0;
  }
  return group.tabs.length;
}

/** 窗口内的分屏数。 */
function splitCount(): number {
  return collectGroups(useLayoutStore.getState().root).length;
}

/** 焦点会话是否处于 `ready`。 */
function focusSessionReady(): boolean {
  const tab = focusTab();
  if (tab === null) {
    return false;
  }
  return tab.phase === 'ready';
}

/** 焦点会话是否处于可重连状态：已结束、失败或可疑。 */
function focusSessionReconnectable(): boolean {
  const tab = focusTab();
  if (tab === null) {
    return false;
  }
  if (tab.suspect) {
    return true;
  }
  return tab.phase === 'closed' || tab.phase === 'failed';
}

/** 当前界面缩放百分比；快照未到达时按默认值。 */
function zoomPercent(): number {
  const snapshot = usePrefsStore.getState().snapshot;
  if (snapshot === null) {
    return ZOOM_DEFAULT;
  }
  return snapshot.effective.zoom_percent;
}

/** 编码仅支持 UTF-8，GBK 的会话内切换恢复后启用（FR-044）。 */
function encodingGbkEnabled(): boolean {
  return false;
}

/** 生成「界面主题等于某模式」的勾选条件。 */
function themeChecked(mode: ThemeMode): () => boolean {
  return () => {
    const snapshot = usePrefsStore.getState().snapshot;
    if (snapshot === null) {
      return false;
    }
    return snapshot.effective.theme_mode === mode;
  };
}

/** 取动作在指定平台上的出厂键位。 */
export function defaultCombosFor(descriptor: ActionDescriptor, platform: PlatformId): readonly string[] {
  if (descriptor.platformCombos === null) {
    return descriptor.defaultCombos;
  }
  return descriptor.platformCombos[platform];
}

/** 动作清单，顺序即菜单内的默认顺序。 */
export const ACTION_DESCRIPTORS: readonly ActionDescriptor[] = Object.freeze([
  // 应用；退出放在文件菜单末尾（声明顺序即菜单顺序），因此先声明其余应用动作
  action({ id: 'app.export-diagnostics', domain: 'app', scope: 'global', menu: inMenu('help') }),
  action({
    id: 'app.command-palette',
    domain: 'app',
    scope: 'global',
    menu: inMenu('view'),
    defaultCombos: ['F1', 'Ctrl+Shift+A'],
  }),

  // 窗口
  action({ id: 'win.new-window', domain: 'win', scope: 'global', menu: inMenu('window') }),
  action({
    id: 'win.close-window',
    domain: 'win',
    scope: 'global',
    menu: inMenu('window'),
    platformCombos: {
      windows: ['Alt+F4'],
      macos: ['Meta+W'],
      linux: ['Alt+F4'],
    },
  }),
  action({
    id: 'win.move-tab-to-new-window',
    domain: 'win',
    scope: 'window',
    menu: null,
    contexts: ['tab'],
    enabledWhen: hasActiveTab,
  }),

  // 会话与标签
  action({
    id: 'session.new-tab',
    domain: 'session',
    scope: 'global',
    menu: inMenu('session'),
    defaultCombos: ['Ctrl+Shift+T'],
  }),
  action({
    id: 'session.close-tab',
    domain: 'session',
    scope: 'window',
    menu: inMenu('session'),
    contexts: ['tab'],
    defaultCombos: ['Ctrl+Shift+W'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'session.close-other-tabs',
    domain: 'session',
    scope: 'window',
    menu: null,
    contexts: ['tab'],
    enabledWhen: () => focusTabCount() > 1,
  }),
  action({
    id: 'session.next-tab',
    domain: 'session',
    scope: 'window',
    menu: inMenu('view', 'tabs'),
    defaultCombos: ['Ctrl+Shift+PageDown'],
    enabledWhen: () => focusTabCount() > 1,
  }),
  action({
    id: 'session.prev-tab',
    domain: 'session',
    scope: 'window',
    menu: inMenu('view', 'tabs'),
    defaultCombos: ['Ctrl+Shift+PageUp'],
    enabledWhen: () => focusTabCount() > 1,
  }),
  action({
    id: 'session.rename-tab',
    domain: 'session',
    scope: 'window',
    menu: null,
    contexts: ['tab'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'session.reconnect',
    domain: 'session',
    scope: 'window',
    menu: inMenu('session'),
    contexts: ['tab'],
    defaultCombos: ['Ctrl+Shift+R'],
    enabledWhen: focusSessionReconnectable,
  }),
  // 勾选态读当前编码；SessionTab 尚无编码字段，编码切换恢复时再接（RV-0004 R-004）。
  action({
    id: 'session.encoding-utf8',
    domain: 'session',
    scope: 'window',
    menu: inMenu('session', 'encoding'),
    enabledWhen: focusSessionReady,
  }),
  action({
    id: 'session.encoding-gbk',
    domain: 'session',
    scope: 'window',
    menu: inMenu('session', 'encoding'),
    enabledWhen: encodingGbkEnabled,
  }),

  // 终端
  action({
    id: 'term.copy',
    domain: 'term',
    scope: 'terminal',
    menu: inMenu('edit'),
    contexts: ['terminal'],
    defaultCombos: ['Ctrl+C'],
    enabledWhen: hasSelectionInFocus,
  }),
  action({
    id: 'term.paste',
    domain: 'term',
    scope: 'terminal',
    menu: inMenu('edit'),
    contexts: ['terminal'],
    defaultCombos: ['Ctrl+Shift+V'],
    enabledWhen: focusSessionReady,
  }),
  action({
    id: 'term.find',
    domain: 'term',
    scope: 'terminal',
    menu: inMenu('edit'),
    defaultCombos: ['Ctrl+Shift+F'],
    enabledWhen: focusSessionReady,
  }),
  action({
    id: 'term.clear',
    domain: 'term',
    scope: 'terminal',
    menu: inMenu('edit'),
    defaultCombos: ['Ctrl+Shift+K'],
    enabledWhen: focusSessionReady,
  }),
  action({
    id: 'term.select-all',
    domain: 'term',
    scope: 'terminal',
    menu: inMenu('edit'),
    contexts: ['terminal'],
    enabledWhen: focusSessionReady,
  }),

  // 视图
  action({
    id: 'view.layout-left',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view'),
    defaultCombos: ['Ctrl+Alt+1'],
    checkedWhen: () => panelVisible('left'),
  }),
  action({
    id: 'view.layout-bottom',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view'),
    defaultCombos: ['Ctrl+Alt+2'],
    checkedWhen: () => panelVisible('bottom'),
  }),
  action({
    id: 'view.layout-right',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view'),
    defaultCombos: ['Ctrl+Alt+3'],
    checkedWhen: () => panelVisible('right'),
  }),
  action({
    id: 'view.show-connections',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('connections'),
  }),
  action({
    id: 'view.show-sessions',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('sessions'),
  }),
  action({
    id: 'view.show-files',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('files'),
  }),
  action({
    id: 'view.show-sendlog',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('sendlog'),
  }),
  action({
    id: 'view.show-transfers',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('transfers'),
  }),
  action({
    id: 'view.show-notices',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'panels'),
    checkedWhen: () => viewActive('notices'),
  }),
  action({
    id: 'view.toolbar-send',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'toolbar'),
    checkedWhen: () => toolbarShown('send'),
  }),
  action({
    id: 'view.toolbar-quick',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'toolbar'),
    checkedWhen: () => toolbarShown('quick'),
  }),
  action({
    id: 'view.toolbar-lock',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'toolbar'),
    enabledWhen: () => anyToolbarShown(),
    checkedWhen: () => toolbarLocked(),
  }),
  action({
    id: 'view.dock-top',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'toolbar'),
    enabledWhen: () => anyToolbarShown(),
    checkedWhen: () => toolbarDocked('top'),
  }),
  action({
    id: 'view.dock-bottom',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'toolbar'),
    enabledWhen: () => anyToolbarShown(),
    checkedWhen: () => toolbarDocked('bottom'),
  }),
  action({
    id: 'view.theme-light',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'theme'),
    checkedWhen: themeChecked('light'),
  }),
  action({
    id: 'view.theme-dark',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'theme'),
    checkedWhen: themeChecked('dark'),
  }),
  action({
    id: 'view.theme-auto',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'theme'),
    checkedWhen: themeChecked('auto'),
  }),
  action({
    id: 'view.zoom-in',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'zoom'),
    enabledWhen: () => zoomPercent() < ZOOM_MAX,
  }),
  action({
    id: 'view.zoom-out',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'zoom'),
    enabledWhen: () => zoomPercent() > ZOOM_MIN,
  }),
  action({
    id: 'view.zoom-reset',
    domain: 'view',
    scope: 'global',
    menu: inMenu('view', 'zoom'),
    enabledWhen: () => zoomPercent() !== ZOOM_DEFAULT,
  }),

  // 分屏
  action({
    id: 'split.left',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    contexts: ['tab', 'split'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'split.right',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    contexts: ['tab', 'split'],
    defaultCombos: ['Ctrl+Shift+Backslash'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'split.up',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    contexts: ['tab', 'split'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'split.down',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    contexts: ['tab', 'split'],
    defaultCombos: ['Ctrl+Shift+Minus'],
    enabledWhen: hasActiveTab,
  }),
  action({
    id: 'split.close',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    contexts: ['split'],
    defaultCombos: ['Ctrl+Shift+X'],
    enabledWhen: () => splitCount() > 1,
  }),
  action({
    id: 'split.next-focus',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    defaultCombos: ['F6'],
    enabledWhen: () => splitCount() > 1,
  }),
  action({
    id: 'split.prev-focus',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    defaultCombos: ['Shift+F6'],
    enabledWhen: () => splitCount() > 1,
  }),
  action({
    id: 'split.equalize',
    domain: 'split',
    scope: 'window',
    menu: inMenu('view', 'split'),
    enabledWhen: () => splitCount() > 1,
  }),

  // 连接
  action({
    id: 'conn.new',
    domain: 'conn',
    scope: 'global',
    menu: inMenu('file'),
    defaultCombos: ['Ctrl+Shift+N'],
  }),
  action({
    id: 'conn.quick',
    domain: 'conn',
    scope: 'global',
    menu: inMenu('file'),
    defaultCombos: ['Ctrl+Shift+Q'],
  }),
  action({ id: 'conn.edit', domain: 'conn', scope: 'global', menu: null, contexts: ['connection'] }),
  action({ id: 'conn.duplicate', domain: 'conn', scope: 'global', menu: null, contexts: ['connection'] }),
  action({ id: 'conn.delete', domain: 'conn', scope: 'global', menu: null, contexts: ['connection'] }),
  action({ id: 'conn.move-to-group', domain: 'conn', scope: 'global', menu: null, contexts: ['connection'] }),
  action({ id: 'conn.new-group', domain: 'conn', scope: 'global', menu: null, contexts: ['group'] }),
  action({ id: 'conn.rename-group', domain: 'conn', scope: 'global', menu: null, contexts: ['group'] }),
  action({ id: 'conn.delete-group', domain: 'conn', scope: 'global', menu: null, contexts: ['group'] }),

  // 文件传输；文件右键归属随 S8 的文件列表渲染落地，先按 4.3.4 声明
  action({
    id: 'sftp.upload',
    domain: 'sftp',
    scope: 'panel',
    menu: inMenu('file', 'transfer'),
    contexts: ['file'],
  }),
  action({
    id: 'sftp.download',
    domain: 'sftp',
    scope: 'panel',
    menu: inMenu('file', 'transfer'),
    contexts: ['file'],
  }),
  action({
    id: 'sftp.new-folder',
    domain: 'sftp',
    scope: 'panel',
    menu: inMenu('file', 'transfer'),
    contexts: ['file'],
  }),
  action({ id: 'sftp.rename', domain: 'sftp', scope: 'panel', menu: null, contexts: ['file'] }),
  action({ id: 'sftp.delete', domain: 'sftp', scope: 'panel', menu: null, contexts: ['file'] }),
  action({
    id: 'sftp.refresh',
    domain: 'sftp',
    scope: 'panel',
    menu: inMenu('file', 'transfer'),
    defaultCombos: ['F5'],
  }),
  action({ id: 'sftp.toggle-hidden', domain: 'sftp', scope: 'panel', menu: inMenu('file', 'transfer') }),
  action({ id: 'sftp.chmod', domain: 'sftp', scope: 'panel', menu: null, contexts: ['file'] }),
  action({ id: 'sftp.chown', domain: 'sftp', scope: 'panel', menu: null, contexts: ['file'] }),
  action({ id: 'sftp.follow-focus', domain: 'sftp', scope: 'panel', menu: inMenu('file', 'transfer') }),

  // 快捷命令管理：工具栏的「＋ 新建」与右键编辑共用同一对话框（PU-019）
  action({
    id: 'app.quick-commands',
    domain: 'app',
    scope: 'global',
    menu: inMenu('file'),
  }),

  // 偏好与配置
  action({
    id: 'pref.open',
    domain: 'pref',
    scope: 'global',
    menu: inMenu('file'),
    defaultCombos: ['Ctrl+Shift+Comma'],
  }),
  action({ id: 'cfg.import', domain: 'cfg', scope: 'global', menu: inMenu('file') }),
  action({ id: 'cfg.export', domain: 'cfg', scope: 'global', menu: inMenu('file') }),

  // 帮助
  action({ id: 'help.keys', domain: 'help', scope: 'global', menu: inMenu('help') }),
  action({ id: 'help.about', domain: 'help', scope: 'global', menu: inMenu('help') }),

  // 应用（续）：退出排在文件菜单末尾，见 `DD-0001` 4.3.4 映射表备注
  action({ id: 'app.quit', domain: 'app', scope: 'global', menu: inMenu('file') }),
]);

/** 组合键中是否为裸 `Ctrl` 组合：只有 `Ctrl` 而无其它修饰键。 */
function isBareCtrlCombo(combo: string): boolean {
  if (!combo.startsWith(`${MODIFIER_ORDER[0]}+`)) {
    return false;
  }
  return !combo.includes('+Shift+') && !combo.includes('+Alt+') && !combo.includes('+Meta+');
}

/** 取组合键的主键。 */
function primaryKeyOf(combo: string): string {
  const parts = combo.split('+');
  const last = parts[parts.length - 1];
  return last ?? '';
}

/** 组合键的修饰键部分。 */
function modifiersOf(combo: string): readonly string[] {
  const parts = combo.split('+');
  return parts.slice(0, -1);
}

/** 校验一条组合键的写法；合法返回 `null`。 */
function checkComboShape(combo: string): string | null {
  if (combo.length === 0) {
    return '组合键为空';
  }
  const modifiers = modifiersOf(combo);
  let previousIndex = -1;
  for (const modifier of modifiers) {
    const index = MODIFIER_ORDER.indexOf(modifier);
    if (index < 0) {
      return `未知修饰键：${modifier}`;
    }
    if (index <= previousIndex) {
      return `修饰键顺序或重复有误：${combo}`;
    }
    previousIndex = index;
  }
  const primary = primaryKeyOf(combo);
  if (primary.length === 0) {
    return `缺少主键：${combo}`;
  }
  if (modifiers.length === 0 && !DEFAULT_FUNCTION_KEY_PATTERN.test(primary)) {
    return `出厂绑定只有 F1 至 F12 可裸用，其余必须带修饰键：${combo}`;
  }
  return null;
}

/** 校验整个注册表，返回问题清单；空数组表示通过。 */
export function validateRegistry(
  descriptors: readonly ActionDescriptor[],
  messageExists: (key: string) => boolean,
): readonly string[] {
  const problems = new Set<string>();
  const seenIds = new Set<string>();
  const domainsWithMenu = new Set<ActionDomain>();
  const menusWithAction = new Set<MenuId>();
  const comboOwners = new Map<string, string>();

  for (const descriptor of descriptors) {
    if (seenIds.has(descriptor.id)) {
      problems.add(`动作标识重复：${descriptor.id}`);
    }
    seenIds.add(descriptor.id);

    if (!messageExists(descriptor.titleKey)) {
      problems.add(`缺少文案键：${descriptor.titleKey}`);
    }

    const prefix = descriptor.id.split('.')[0] ?? '';
    if (prefix !== descriptor.domain) {
      problems.add(`动作域与标识前缀不一致：${descriptor.id}`);
    }

    const seenContexts = new Set<ContextTarget>();
    for (const target of descriptor.contexts) {
      if (seenContexts.has(target)) {
        problems.add(`右键归属重复：${descriptor.id} ${target}`);
      }
      seenContexts.add(target);
    }

    if (descriptor.menu === null && descriptor.contexts.length === 0) {
      problems.add(`动作没有任何入口：${descriptor.id}`);
    }

    if (descriptor.menu !== null) {
      domainsWithMenu.add(descriptor.domain);
      menusWithAction.add(descriptor.menu.menu);
    }

    if (descriptor.platformCombos !== null && descriptor.defaultCombos.length > 0) {
      problems.add(`同时声明了 defaultCombos 与 platformCombos：${descriptor.id}`);
    }

    for (const platform of ALL_PLATFORMS) {
      const withinAction = new Set<string>();
      const combos = defaultCombosFor(descriptor, platform);
      if (combos.length > MAX_COMBOS_PER_ACTION) {
        problems.add(`出厂键位超过 ${MAX_COMBOS_PER_ACTION} 个：${descriptor.id}`);
      }
      for (const combo of combos) {
        if (withinAction.has(combo)) {
          problems.add(`同一动作内组合键重复：${descriptor.id} ${combo}`);
        }
        withinAction.add(combo);

        const shapeProblem = checkComboShape(combo);
        if (shapeProblem !== null) {
          problems.add(`${descriptor.id}：${shapeProblem}`);
        }

        const allowedBareCtrl =
          descriptor.id === BARE_CTRL_EXCEPTION.id && combo === BARE_CTRL_EXCEPTION.combo;
        if (!allowedBareCtrl && isBareCtrlCombo(combo)) {
          problems.add(`出厂绑定不得使用裸 Ctrl 组合：${descriptor.id} ${combo}`);
        }

        const key = `${platform}|${descriptor.scope}|${combo}`;
        const owner = comboOwners.get(key);
        if (owner !== undefined && owner !== descriptor.id) {
          problems.add(`组合键跨动作冲突：${combo}（${owner} 与 ${descriptor.id}）`);
        }
        comboOwners.set(key, descriptor.id);
      }
    }
  }

  for (const menu of MENU_ORDER) {
    if (!menusWithAction.has(menu)) {
      problems.add(`一级菜单没有任何动作：${menu}`);
    }
  }

  for (const descriptor of descriptors) {
    if (descriptor.domain === 'tun') {
      continue;
    }
    if (!domainsWithMenu.has(descriptor.domain)) {
      problems.add(`动作域没有落在任何一级菜单：${descriptor.domain}`);
    }
  }

  return [...problems];
}

/** 注册表不合法；消息里逐条列出问题项。 */
export class ActionRegistryError extends Error {
  /** 逐条问题项 */
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`动作注册表校验失败：\n${problems.join('\n')}`);
    this.name = 'ActionRegistryError';
    this.problems = problems;
  }
}

/** 校验失败即抛出；模块加载时调用一次，让声明错误在建期暴露。 */
export function assertRegistry(
  descriptors: readonly ActionDescriptor[],
  messageExists: (key: string) => boolean,
): void {
  const problems = validateRegistry(descriptors, messageExists);
  if (problems.length > 0) {
    throw new ActionRegistryError(problems);
  }
}

assertRegistry(ACTION_DESCRIPTORS, hasMessage);
