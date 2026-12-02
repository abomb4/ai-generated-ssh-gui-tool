// 面板切片：左、右、底三块面板的可见性、视图归属、激活项与尺寸。
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「面板、视图与工具栏」、5.4 API-111
// Ref: TASK-0028 / FR-026（工具栏显隐、顺序、锁定与停靠）
//
// 面板与视图状态只按运行期记忆，不落盘；重启后由 `createDefaultPanels` 回到出厂状态。
// 视图在同一时刻只属于一块面板；移动与关闭视图是参数化操作，不进动作注册表。
// 依赖方向单向：本切片不引用动作注册表或任何组件。

import { create } from 'zustand';

/** 面板标识；顺序也是界面从左到右、从上到下。 */
export type PanelId = 'left' | 'right' | 'bottom';

/** 视图标识；出现在 `view.show-*` 动作与运行期状态里，不落盘。 */
export type ViewId = 'connections' | 'sessions' | 'files' | 'sendlog' | 'transfers' | 'notices';

/** 三块面板的固定顺序。 */
export const PANEL_IDS: readonly PanelId[] = ['left', 'right', 'bottom'];

/** 六个内置视图。 */
export const VIEW_IDS: readonly ViewId[] = [
  'connections',
  'sessions',
  'files',
  'sendlog',
  'transfers',
  'notices',
];

/** 左右面板宽度下限。 */
export const PANEL_WIDTH_MIN = 200;

/** 左右面板宽度上限。 */
export const PANEL_WIDTH_MAX = 600;

/** 底部面板高度下限。 */
export const PANEL_HEIGHT_MIN = 120;

/** 底部面板高度上限。 */
export const PANEL_HEIGHT_MAX = 600;

/** 工具栏标识；顺序也是默认的上下顺序，命令发送在上。 */
export type ToolbarId = 'send' | 'quick';

/** 工具栏停靠边：菜单栏下方或状态栏上方。 */
export type ToolbarDock = 'top' | 'bottom';

/** 两条工具栏的固定标识。 */
export const TOOLBAR_IDS: readonly ToolbarId[] = ['send', 'quick'];

/** 工具栏的运行期状态。 */
export interface ToolbarState {
  /** 每行是否显示；两行都隐藏时整块工具栏收缩为零高 */
  readonly visible: Readonly<Record<ToolbarId, boolean>>;
  /** 上下顺序，首项在最上 */
  readonly order: readonly ToolbarId[];
  /** 停靠边 */
  readonly dock: ToolbarDock;
  /** 锁定后标题不可拖拽 */
  readonly locked: boolean;
}

/** 单块面板的运行期状态。 */
export interface PanelState {
  /** 是否可见；视图为空时必须为假 */
  readonly visible: boolean;
  /** 持有的视图，顺序即页签顺序 */
  readonly views: readonly ViewId[];
  /** 激活视图；必须落在 `views` 内，为空时为 `null` */
  readonly active: ViewId | null;
  /** 左右为宽度、底部为高度 */
  readonly size: number;
}

/** 三块面板的状态快照。 */
export type PanelMap = Readonly<Record<PanelId, PanelState>>;

/** 视图的出厂归属面板；关闭视图后 `view.show-*` 回到这里或最近一次迁移目标。 */
export const DEFAULT_HOMES: Readonly<Record<ViewId, PanelId>> = Object.freeze({
  connections: 'left',
  sessions: 'left',
  files: 'left',
  sendlog: 'bottom',
  transfers: 'right',
  notices: 'bottom',
});

interface PanelStoreState extends PanelMap {
  /** 每个视图最近一次归属的面板；关闭视图不清除，用于恢复 */
  readonly homes: Readonly<Record<ViewId, PanelId>>;
  /** 两条工具栏的显隐、顺序、锁定与停靠 */
  readonly toolbar: ToolbarState;
  /** 显示或隐藏一条工具栏 */
  readonly toggleToolbar: (id: ToolbarId) => void;
  /** 把一条工具栏拖到另一条的位置，交换上下顺序 */
  readonly reorderToolbars: (from: ToolbarId, to: ToolbarId) => void;
  /** 整块工具栏停靠到顶部或底部 */
  readonly setToolbarDock: (dock: ToolbarDock) => void;
  /** 切换锁定；锁定后标题不再可拖 */
  readonly toggleToolbarLock: () => void;
  /** 显示并激活一个视图；面板隐藏时一并显示 */
  readonly showView: (view: ViewId) => void;
  /** 显示或隐藏一块面板；无视图的面板保持隐藏 */
  readonly togglePanel: (panel: PanelId) => void;
  /** 隐藏一块面板，视图与尺寸保留 */
  readonly hidePanel: (panel: PanelId) => void;
  /** 激活面板内的一个视图 */
  readonly activateView: (panel: PanelId, view: ViewId) => void;
  /** 把视图迁移到另一块面板；原面板为空即隐藏 */
  readonly moveView: (view: ViewId, target: PanelId) => void;
  /** 把视图加入指定面板；视图已在别的面板时等价于迁移 */
  readonly addView: (panel: PanelId, view: ViewId) => void;
  /** 关闭视图；面板保留为空，可从面板菜单重新加入 */
  readonly closeView: (view: ViewId) => void;
  /** 设置面板尺寸，按方向夹取到上下限 */
  readonly setSize: (panel: PanelId, size: number) => void;
  /** 回到出厂归属、可见性与尺寸 */
  readonly reset: () => void;
}

/**
 * 出厂三面板状态，见 `DD-0001` 4.3.5「出厂归属」与「默认布局」。
 *
 * @returns 新的面板快照；每次调用返回独立对象，供重置与单测使用
 */
export function createDefaultPanels(): PanelMap {
  return {
    left: {
      visible: true,
      views: ['connections', 'sessions', 'files'],
      active: 'connections',
      size: 264,
    },
    right: {
      visible: false,
      views: ['transfers'],
      active: 'transfers',
      size: 250,
    },
    bottom: {
      visible: false,
      views: ['sendlog', 'notices'],
      active: 'sendlog',
      size: 180,
    },
  };
}

/**
 * 出厂工具栏状态，见 `DD-0001` 4.3.5「默认布局」。
 *
 * @returns 新的工具栏快照；两行可见、锁定、停靠底部
 */
export function createDefaultToolbar(): ToolbarState {
  return {
    visible: { send: true, quick: true },
    order: ['send', 'quick'],
    dock: 'bottom',
    locked: true,
  };
}

/**
 * 判断字符串是否为工具栏标识；拖拽载荷来自 DOM，必须运行时收窄。
 *
 * @param value 待判定字符串
 * @returns 是两条工具栏之一时为 `true`
 */
export function isToolbarId(value: string): value is ToolbarId {
  return value === 'send' || value === 'quick';
}

/**
 * 把一条工具栏移到另一条的位置；找不到或原地不动时返回原顺序的副本。
 *
 * @param order 当前上下顺序
 * @param from 被拖动的工具栏
 * @param to 落点工具栏，拖动项插到它的位置
 * @returns 新的上下顺序
 */
export function reorderToolbars(
  order: readonly ToolbarId[],
  from: ToolbarId,
  to: ToolbarId,
): ToolbarId[] {
  const fromIndex = order.indexOf(from);
  const toIndex = order.indexOf(to);
  if (fromIndex < 0 || toIndex < 0) {
    return [...order];
  }
  if (fromIndex === toIndex) {
    return [...order];
  }
  const next = [...order];
  next.splice(fromIndex, 1);
  next.splice(toIndex, 0, from);
  return next;
}

/**
 * 判断字符串是否为内置视图标识；拖拽载荷来自 DOM，必须运行时收窄。
 *
 * @param value 待判定字符串
 * @returns 是六个视图之一时为 `true`
 */
export function isViewId(value: string): value is ViewId {
  switch (value) {
    case 'connections':
    case 'sessions':
    case 'files':
    case 'sendlog':
    case 'transfers':
    case 'notices':
      return true;
    default:
      return false;
  }
}

/**
 * 按方向夹取面板尺寸。
 *
 * @param panel 面板标识
 * @param size 期望尺寸，左右为宽度、底部为高度
 * @returns 落在 200 至 600（宽）或 120 至 600（高）之间的尺寸
 */
export function clampPanelSize(panel: PanelId, size: number): number {
  if (panel === 'bottom') {
    return Math.min(PANEL_HEIGHT_MAX, Math.max(PANEL_HEIGHT_MIN, size));
  }
  return Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, size));
}

/**
 * 找出视图当前所属的面板。
 *
 * @param panels 面板快照
 * @param view 视图标识
 * @returns 所属面板；视图不在任何面板时为 `null`
 */
export function panelOfView(panels: PanelMap, view: ViewId): PanelId | null {
  for (const panel of PANEL_IDS) {
    if (panels[panel].views.includes(view)) {
      return panel;
    }
  }
  return null;
}

/**
 * 视图是否为「可见面板的激活视图」；菜单勾选态用它。
 *
 * @param panels 面板快照
 * @param view 视图标识
 * @returns 面板可见且该视图处于激活态时为 `true`
 */
export function isViewActive(panels: PanelMap, view: ViewId): boolean {
  const panelId = panelOfView(panels, view);
  if (panelId === null) {
    return false;
  }
  const panel = panels[panelId];
  return panel.visible && panel.active === view;
}

/** 穷尽检查：面板标识新增取值但未接分支时立即失败。 */
function assertNever(value: never): never {
  throw new Error(`未知面板：${String(value)}`);
}

/** 单块面板的补丁写回；返回只含该面板键的部分状态。 */
function patchPanel(
  state: PanelStoreState,
  panel: PanelId,
  patch: Partial<PanelState>,
): Partial<PanelStoreState> {
  const next: PanelState = { ...state[panel], ...patch };
  switch (panel) {
    case 'left':
      return { left: next };
    case 'right':
      return { right: next };
    case 'bottom':
      return { bottom: next };
    default:
      return assertNever(panel);
  }
}

/** 面板移除一个视图后求新的激活项：原激活项还在就保留，否则取剩余第一个。 */
function activeAfterRemoval(panel: PanelState, removed: ViewId): ViewId | null {
  if (panel.active !== removed && panel.active !== null) {
    return panel.active;
  }
  return panel.views.find((view) => view !== removed) ?? null;
}

/** 从面板移除视图；可见性不变，关闭最后一个视图时面板保留为空。 */
function withoutView(panel: PanelState, view: ViewId): PanelState {
  const views = panel.views.filter((item) => item !== view);
  return {
    visible: panel.visible,
    views,
    active: activeAfterRemoval(panel, view),
    size: panel.size,
  };
}

/** 把视图加入面板并激活；面板可见。 */
function withView(panel: PanelState, view: ViewId): PanelState {
  const views = panel.views.includes(view) ? panel.views : [...panel.views, view];
  return { visible: true, views, active: view, size: panel.size };
}

export const usePanelStore = create<PanelStoreState>()((set, get) => ({
  ...createDefaultPanels(),
  homes: DEFAULT_HOMES,
  toolbar: createDefaultToolbar(),

  toggleToolbar: (id) => {
    set((state) => ({
      toolbar: {
        ...state.toolbar,
        visible: { ...state.toolbar.visible, [id]: !state.toolbar.visible[id] },
      },
    }));
  },

  reorderToolbars: (from, to) => {
    set((state) => ({
      toolbar: { ...state.toolbar, order: reorderToolbars(state.toolbar.order, from, to) },
    }));
  },

  setToolbarDock: (dock) => {
    set((state) => ({ toolbar: { ...state.toolbar, dock } }));
  },

  toggleToolbarLock: () => {
    set((state) => ({ toolbar: { ...state.toolbar, locked: !state.toolbar.locked } }));
  },

  showView: (view) => {
    const state = get();
    const current = panelOfView(state, view);
    const target = current ?? state.homes[view];
    set(patchPanel(state, target, withView(state[target], view)));
  },

  togglePanel: (panel) => {
    const state = get();
    const current = state[panel];
    if (current.visible) {
      set(patchPanel(state, panel, { visible: false }));
      return;
    }
    const active = current.active ?? current.views[0] ?? null;
    set(patchPanel(state, panel, { visible: true, active }));
  },

  hidePanel: (panel) => {
    const state = get();
    set(patchPanel(state, panel, { visible: false }));
  },

  activateView: (panel, view) => {
    const state = get();
    if (!state[panel].views.includes(view)) {
      return;
    }
    set(patchPanel(state, panel, { active: view }));
  },

  moveView: (view, target) => {
    const state = get();
    const source = panelOfView(state, view);
    if (source === null || source === target) {
      return;
    }
    const homes: Record<ViewId, PanelId> = { ...state.homes, [view]: target };
    const sourcePanel = withoutView(state[source], view);
    const sourceNext: PanelState =
      sourcePanel.views.length === 0 ? { ...sourcePanel, visible: false } : sourcePanel;
    const targetPanel = withView(state[target], view);
    set({
      ...patchPanel(state, source, sourceNext),
      ...patchPanel(state, target, targetPanel),
      homes,
    });
  },

  addView: (panel, view) => {
    const state = get();
    const source = panelOfView(state, view);
    if (source === panel) {
      set(patchPanel(state, panel, { visible: true, active: view }));
      return;
    }
    if (source !== null) {
      get().moveView(view, panel);
      return;
    }
    const homes: Record<ViewId, PanelId> = { ...state.homes, [view]: panel };
    set({ ...patchPanel(state, panel, withView(state[panel], view)), homes });
  },

  closeView: (view) => {
    const state = get();
    const panel = panelOfView(state, view);
    if (panel === null) {
      return;
    }
    set(patchPanel(state, panel, withoutView(state[panel], view)));
  },

  setSize: (panel, size) => {
    const state = get();
    set(patchPanel(state, panel, { size: clampPanelSize(panel, size) }));
  },

  reset: () => {
    set({ ...createDefaultPanels(), homes: DEFAULT_HOMES, toolbar: createDefaultToolbar() });
  },
}));
