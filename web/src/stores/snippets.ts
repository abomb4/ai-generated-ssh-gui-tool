// 快捷命令切片：命令列表、分组与增删改排序。
// Ref: TASK-0024 / FR-025、FR-027、DD-0001 4.1.5、4.3.6、5.1 API-054 至 API-057
//
// 命令的唯一来源是 `snippets.json`：写命令成功后整体刷新，界面不本地改序，
// 避免「拖完再刷新」把顺序冲掉。分组是命令上的自由文本，不是独立实体。

import { create } from 'zustand';

import { describeError } from '../ipc/errors';
import { snippetDelete, snippetList, snippetReorder, snippetSave } from '../ipc/gateway';
import { t } from '../locales';
import type { QuickCommand } from '../types/generated/QuickCommand';
import { useToastStore } from './toasts';

/** 未分组命令在界面上的分组名。 */
export const NO_GROUP_LABEL = '';

interface SnippetsState {
  /** 全部命令，按分组与组内顺序排列 */
  readonly commands: QuickCommand[];
  /** 首次加载中 */
  readonly loading: boolean;
  /** 最近一次错误文本；无错误为 `null` */
  readonly error: string | null;
  /** 拉取全部命令 */
  readonly load: () => Promise<void>;
  /** 新建或保存；成功返回命令标识，失败返回 `null` 并提示 */
  readonly save: (command: QuickCommand, isNew: boolean) => Promise<string | null>;
  /** 删除；成功返回 `true` */
  readonly remove: (id: string) => Promise<boolean>;
  /** 移动到目标分组的指定位置；成功返回 `true` */
  readonly reorder: (id: string, group: string | null, index: number) => Promise<boolean>;
}

/**
 * 取命令的分组名；未分组返回空串。
 *
 * @param command 快捷命令
 * @returns 分组名或空串
 */
export function groupOf(command: QuickCommand): string {
  return command.group ?? NO_GROUP_LABEL;
}

/**
 * 列出全部出现过的分组，按命令顺序去重；未分组排在最前。
 *
 * @param commands 快捷命令列表
 * @returns 分组名数组，首项为空串表示未分组（仅当存在未分组命令）
 */
export function groupNames(commands: readonly QuickCommand[]): string[] {
  const names: string[] = [];
  for (const command of commands) {
    const name = groupOf(command);
    if (!names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

/**
 * 取同组命令，保持传入顺序。
 *
 * @param commands 快捷命令列表
 * @param group 分组名；空串表示未分组
 * @returns 同组命令
 */
export function commandsInGroup(
  commands: readonly QuickCommand[],
  group: string,
): QuickCommand[] {
  return commands.filter((command) => groupOf(command) === group);
}

function errorText(error: unknown): string {
  return describeError(error, t);
}

export const useSnippetsStore = create<SnippetsState>((set, get) => ({
  commands: [],
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const commands = await snippetList(null);
      set({ commands, loading: false });
    } catch (error: unknown) {
      set({ loading: false, error: errorText(error) });
    }
  },

  save: async (command, isNew) => {
    try {
      const id = await snippetSave(command, isNew);
      await get().load();
      set({ error: null });
      return id;
    } catch (error: unknown) {
      const text = errorText(error);
      set({ error: text });
      useToastStore.getState().push(text);
      return null;
    }
  },

  remove: async (id) => {
    try {
      await snippetDelete(id);
      await get().load();
      set({ error: null });
      return true;
    } catch (error: unknown) {
      const text = errorText(error);
      set({ error: text });
      useToastStore.getState().push(text);
      return false;
    }
  },

  reorder: async (id, group, index) => {
    try {
      await snippetReorder(id, group, index);
      await get().load();
      set({ error: null });
      return true;
    } catch (error: unknown) {
      const text = errorText(error);
      set({ error: text });
      useToastStore.getState().push(text);
      return false;
    }
  },
}));
