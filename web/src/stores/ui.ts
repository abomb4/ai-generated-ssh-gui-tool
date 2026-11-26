// 交互切片：编辑器与对话框的打开目标、标签重命名态。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.1「状态切片」
//
// 动作分发（菜单栏、右键菜单、后续命令面板与快捷键）不能直接碰组件的局部状态，
// 因此把这些「要打开什么」的意图放在本切片，由对应组件订阅后渲染。

import { create } from 'zustand';

import type { Group } from '../types/generated/Group';

/** 打开连接编辑器的目标。 */
export type ConnectionEditorTarget =
  | { readonly kind: 'new'; readonly groupId: string | null }
  | { readonly kind: 'edit'; readonly id: string };

/** 打开分组命名对话框的目标。 */
export type GroupDialogState =
  | { readonly mode: 'create'; readonly parentId: string | null }
  | { readonly mode: 'rename'; readonly group: Group };

interface UiState {
  /** 连接编辑器目标；`null` 表示未打开 */
  readonly connectionEditor: ConnectionEditorTarget | null;
  /** 分组对话框目标；`null` 表示未打开 */
  readonly groupDialog: GroupDialogState | null;
  /** 正在就地重命名的标签键；`null` 表示没有 */
  readonly renamingTabKey: string | null;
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
}

export const useUiStore = create<UiState>()((set) => ({
  connectionEditor: null,
  groupDialog: null,
  renamingTabKey: null,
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
}));
