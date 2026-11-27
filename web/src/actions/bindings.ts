// 生效键位：用户绑定整条覆盖出厂绑定。
// Ref: TASK-0022 / FR-032、DD-0001 4.1.5「默认绑定合并」、4.3.4「按键解析顺序」
//
// 合并规则只有一条：某动作存在用户条目（含空数组）时，出厂绑定对该动作不再生效；
// 空数组合法，表示显式不绑定。菜单、右键菜单、命令面板与按键路由都从这里取组合键。

import { useKeymapStore } from '../stores/keymap';
import { defaultCombosFor } from './registry';
import type { ActionDescriptor, PlatformId } from './registry';

/** 取动作的生效组合键：有用户条目就用它，否则回落到出厂绑定。 */
export function effectiveCombosOf(
  descriptor: ActionDescriptor,
  platform: PlatformId,
  userBindings: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  const user = userBindings.get(descriptor.id);
  if (user === undefined) {
    return defaultCombosFor(descriptor, platform);
  }
  return user;
}

/** 当前用户绑定表；模型构建时读一次，不订阅，调用方在打开时重建模型。 */
export function currentUserBindings(): ReadonlyMap<string, readonly string[]> {
  return useKeymapStore.getState().userBindings;
}

/** 已有用户条目的动作集合；按键解析据此抑制出厂绑定回落。 */
export function overriddenActionIds(
  userBindings: ReadonlyMap<string, readonly string[]>,
): ReadonlySet<string> {
  return new Set(userBindings.keys());
}
