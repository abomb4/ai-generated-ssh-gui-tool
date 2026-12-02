// 交互切片：编辑器与对话框的打开目标、标签重命名态、查找条、命令面板运行态。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.1「状态切片」
// Ref: TASK-0020 / FR-043、API-113（查找条归 `ui` 切片）
// Ref: TASK-0021 / FR-028、FR-029（命令面板打开态与最近使用归 `ui` 切片）
//
// 动作分发（菜单栏、右键菜单、快捷键与命令面板）不能直接碰组件的局部状态，
// 因此把这些「要打开什么」的意图放在本切片，由对应组件订阅后渲染。
// 查找条按标签键各存一份：多标签同时开查找互不影响，只按运行期记忆、不落盘。

import { create } from 'zustand';

import type { Group } from '../types/generated/Group';

/** 命令面板最近使用保留的条目数；超出后丢弃最旧的一条。 */
const PALETTE_RECENT_LIMIT = 20;

/** 打开连接编辑器的目标。 */
export type ConnectionEditorTarget =
  | { readonly kind: 'new'; readonly groupId: string | null }
  | { readonly kind: 'edit'; readonly id: string };

/** 打开分组命名对话框的目标。 */
export type GroupDialogState =
  | { readonly mode: 'create'; readonly parentId: string | null }
  | { readonly mode: 'rename'; readonly group: Group };

/** 单个标签的查找条状态。 */
export interface FindBarState {
  /** 是否展开 */
  readonly open: boolean;
  /** 查询串；关闭时清空 */
  readonly query: string;
  /** 是否区分大小写 */
  readonly caseSensitive: boolean;
}

/** 未打开过查找条的标签使用的空状态；引用稳定，避免选择器每次返回新对象。 */
export const EMPTY_FIND_BAR: FindBarState = Object.freeze({
  open: false,
  query: '',
  caseSensitive: false,
});

/** 按标签键求下一份查找条状态。 */
function withFindBar(
  bars: Readonly<Record<string, FindBarState>>,
  tabKey: string,
  patch: Partial<FindBarState>,
): Readonly<Record<string, FindBarState>> {
  const current = bars[tabKey] ?? EMPTY_FIND_BAR;
  const next: FindBarState = { ...current, ...patch };
  return { ...bars, [tabKey]: next };
}

interface UiState {
  /** 连接编辑器目标；`null` 表示未打开 */
  readonly connectionEditor: ConnectionEditorTarget | null;
  /** 分组对话框目标；`null` 表示未打开 */
  readonly groupDialog: GroupDialogState | null;
  /** 正在就地重命名的标签键；`null` 表示没有 */
  readonly renamingTabKey: string | null;
  /** 按标签键索引的查找条状态 */
  readonly findBars: Readonly<Record<string, FindBarState>>;
  /** 命令面板是否打开 */
  readonly paletteOpen: boolean;
  /** 命令面板最近使用的条目 ID，越靠前越新 */
  readonly paletteRecent: readonly string[];
  /** 快捷键一览是否打开 */
  readonly keysDialogOpen: boolean;
  /** 快捷命令管理是否打开 */
  readonly snippetsOpen: boolean;
  /** 是否正在录制组合键；录制期间全局按键路由暂停 */
  readonly keysRecording: boolean;
  /** 打开连接编辑器 */
  readonly openConnectionEditor: (target: ConnectionEditorTarget) => void;
  /** 关闭连接编辑器 */
  readonly closeConnectionEditor: () => void;
  /** 打开分组命名对话框 */
  readonly openGroupDialog: (dialog: GroupDialogState) => void;
  /** 关闭分组命名对话框 */
  readonly closeGroupDialog: () => void;
  /** 进入标签重命名态 */
  readonly beginRenameTab: (tabKey: string) => void;
  /** 退出标签重命名态 */
  readonly endRenameTab: () => void;
  /** 展开该标签的查找条 */
  readonly openFind: (tabKey: string) => void;
  /** 收起该标签的查找条并清空查询 */
  readonly closeFind: (tabKey: string) => void;
  /** 写入查询串 */
  readonly setFindQuery: (tabKey: string, query: string) => void;
  /** 切换区分大小写 */
  readonly toggleFindCase: (tabKey: string) => void;
  /** 丢弃该标签的查找条状态；标签关闭时调用 */
  readonly forgetFind: (tabKey: string) => void;
  /** 打开命令面板 */
  readonly openPalette: () => void;
  /** 关闭命令面板 */
  readonly closePalette: () => void;
  /** 记录一次命令面板条目使用；重复使用提到最前 */
  readonly notePaletteUse: (id: string) => void;
  /** 打开快捷键一览 */
  readonly openKeysDialog: () => void;
  /** 关闭快捷键一览 */
  readonly closeKeysDialog: () => void;
  /** 进入或退出组合键录制态 */
  readonly setKeysRecording: (recording: boolean) => void;
  /** 打开快捷命令管理 */
  readonly openSnippets: () => void;
  /** 关闭快捷命令管理 */
  readonly closeSnippets: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  connectionEditor: null,
  groupDialog: null,
  renamingTabKey: null,
  findBars: {},
  paletteOpen: false,
  paletteRecent: [],
  keysDialogOpen: false,
  keysRecording: false,
  snippetsOpen: false,
  openConnectionEditor: (target) => {
    set({ connectionEditor: target });
  },
  closeConnectionEditor: () => {
    set({ connectionEditor: null });
  },
  openGroupDialog: (dialog) => {
    set({ groupDialog: dialog });
  },
  closeGroupDialog: () => {
    set({ groupDialog: null });
  },
  beginRenameTab: (tabKey) => {
    set({ renamingTabKey: tabKey });
  },
  endRenameTab: () => {
    set({ renamingTabKey: null });
  },
  openFind: (tabKey) => {
    set((state) => ({ findBars: withFindBar(state.findBars, tabKey, { open: true }) }));
  },
  closeFind: (tabKey) => {
    set((state) => ({ findBars: withFindBar(state.findBars, tabKey, { open: false, query: '' }) }));
  },
  setFindQuery: (tabKey, query) => {
    set((state) => ({ findBars: withFindBar(state.findBars, tabKey, { query }) }));
  },
  toggleFindCase: (tabKey) => {
    set((state) => {
      const current = state.findBars[tabKey] ?? EMPTY_FIND_BAR;
      return {
        findBars: withFindBar(state.findBars, tabKey, { caseSensitive: !current.caseSensitive }),
      };
    });
  },
  forgetFind: (tabKey) => {
    set((state) => {
      const next = { ...state.findBars };
      delete next[tabKey];
      return { findBars: next };
    });
  },
  openPalette: () => {
    set({ paletteOpen: true });
  },
  closePalette: () => {
    set({ paletteOpen: false });
  },
  notePaletteUse: (id) => {
    set((state) => {
      const rest = state.paletteRecent.filter((entry) => entry !== id);
      return { paletteRecent: [id, ...rest].slice(0, PALETTE_RECENT_LIMIT) };
    });
  },
  openKeysDialog: () => {
    set({ keysDialogOpen: true });
  },
  closeKeysDialog: () => {
    set({ keysDialogOpen: false, keysRecording: false });
  },
  setKeysRecording: (recording) => {
    set({ keysRecording: recording });
  },
  openSnippets: () => {
    set({ snippetsOpen: true });
  },
  closeSnippets: () => {
    set({ snippetsOpen: false });
  },
}));
