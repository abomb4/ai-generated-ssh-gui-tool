// 快捷键切片：用户绑定的只读副本与写入入口。
// Ref: TASK-0022 / FR-032、DD-0001 5.4 API-061 至 API-063
//
// 后端是绑定的唯一作者：保存与重置后都重新拉一次，界面不自行猜测落盘结果。
// 出厂绑定不在本切片，生效表由 `actions/bindings.ts` 按注册表合并。

import { create } from 'zustand';

import { keyList, keyReset, keySave } from '../ipc/gateway';
import type { BindingScope } from '../types/generated/BindingScope';
import type { Keybinding } from '../types/generated/Keybinding';

/** 把用户绑定数组折成「动作 → 组合键」的只读表。 */
export function toBindingMap(
  bindings: readonly Keybinding[],
): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, readonly string[]>();
  for (const binding of bindings) {
    map.set(binding.action_id, binding.combos);
  }
  return map;
}

interface KeymapState {
  /** 后端返回的用户绑定 */
  readonly bindings: readonly Keybinding[];
  /** 由 `bindings` 折出的查表，供合并与按键解析直接使用 */
  readonly userBindings: ReadonlyMap<string, readonly string[]>;
  /** 是否已完成首次加载 */
  readonly loaded: boolean;
  /** 首次加载；失败抛出，由调用方提示 */
  readonly load: () => Promise<void>;
  /** 用后端返回值替换本地副本 */
  readonly replace: (bindings: readonly Keybinding[]) => void;
  /** 保存一个动作的绑定并重新拉取 */
  readonly save: (actionId: string, combos: readonly string[], scope: BindingScope) => Promise<void>;
  /** 删除绑定（空数组表示全部）并重新拉取 */
  readonly reset: (actionIds: readonly string[]) => Promise<void>;
}

/** 拉取用户绑定并同步本地副本。 */
async function reload(): Promise<Pick<KeymapState, 'bindings' | 'userBindings' | 'loaded'>> {
  const bindings = await keyList();
  return { bindings, userBindings: toBindingMap(bindings), loaded: true };
}

export const useKeymapStore = create<KeymapState>()((set) => ({
  bindings: [],
  userBindings: new Map(),
  loaded: false,
  load: async () => {
    set(await reload());
  },
  replace: (bindings) => {
    set({ bindings, userBindings: toBindingMap(bindings), loaded: true });
  },
  save: async (actionId, combos, scope) => {
    await keySave({ action_id: actionId, combos: [...combos], scope });
    set(await reload());
  },
  reset: async (actionIds) => {
    await keyReset(actionIds);
    set(await reload());
  },
}));
