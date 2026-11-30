// 快捷键编辑的纯函数：生效表、草稿增减、冲突与上限判定。
// Ref: TASK-0022 / FR-032、DD-0001 4.3.4「冲突检测」、7.3 TP-053
//
// 生效表由注册表与用户绑定合并：存在用户条目即整条覆盖出厂绑定，空数组表示显式不绑定。
// 冲突只在相同作用域内成立；注册表中已不存在的动作保留为 `stale`，列在末尾等待删除。

import { effectiveCombosOf } from '../../actions/bindings';
import { MAX_COMBOS_PER_ACTION } from '../../actions/registry';
import type { ActionDescriptor, ActionScope, PlatformId } from '../../actions/registry';
import type { Keybinding } from '../../types/generated/Keybinding';

/** 编辑草稿：动作标识到组合键数组的只读表。 */
export type CombosDraft = ReadonlyMap<string, readonly string[]>;

/** 快捷键一览中的一行。 */
export interface BindingRow {
  /** 动作标识；`stale` 行也用它显示 */
  readonly actionId: string;
  /** 动作标题文案键；`stale` 行为 `null` */
  readonly titleKey: string | null;
  /** 作用域 */
  readonly scope: ActionScope;
  /** 生效组合键 */
  readonly combos: readonly string[];
  /** 动作已不在注册表中 */
  readonly stale: boolean;
  /** 是否已有用户条目 */
  readonly overridden: boolean;
}

/** 一次增删的结果；失败时给出原因与占用者。 */
export type ComboOutcome =
  | { readonly ok: true; readonly combos: readonly string[] }
  | {
      readonly ok: false;
      readonly issue: 'limit' | 'duplicate' | 'conflict' | 'unavailable';
      readonly combo: string;
      readonly ownerActionId: string | null;
    };

/**
 * 由注册表、平台与用户绑定构建一览行。
 *
 * 注册表顺序在前，`stale` 行按用户绑定文件顺序追加在后。
 *
 * @param descriptors 动作注册表
 * @param platform 当前平台
 * @param bindings 后端返回的用户绑定
 * @returns 一览行
 */
export function buildBindingRows(
  descriptors: readonly ActionDescriptor[],
  platform: PlatformId,
  bindings: readonly Keybinding[],
): readonly BindingRow[] {
  const userBindings = new Map<string, readonly string[]>();
  for (const binding of bindings) {
    userBindings.set(binding.action_id, binding.combos);
  }
  const rows: BindingRow[] = descriptors.map((descriptor) => ({
    actionId: descriptor.id,
    titleKey: descriptor.titleKey,
    scope: descriptor.scope,
    combos: effectiveCombosOf(descriptor, platform, userBindings),
    stale: false,
    overridden: userBindings.has(descriptor.id),
  }));

  const known = new Set(descriptors.map((descriptor) => descriptor.id));
  const staleRows: BindingRow[] = bindings
    .filter((binding) => !known.has(binding.action_id))
    .map((binding) => ({
      actionId: binding.action_id,
      titleKey: null,
      scope: binding.scope,
      combos: binding.combos,
      stale: true,
      overridden: true,
    }));

  return [...rows, ...staleRows];
}

/**
 * 一行的显示标题：注册表动作取文案键，失效项直接显示动作标识。
 *
 * @param row 一览行
 * @param translate 文案函数
 * @returns 可直接渲染的标题
 */
export function rowTitle(row: BindingRow, translate: (key: string) => string): string {
  if (row.titleKey === null) {
    return row.actionId;
  }
  return translate(row.titleKey);
}

/**
 * 把增删失败的结果渲染成一句可读提示。
 *
 * 上限文案在满 4 个时必达：`＋` 始终可点，录制后由这里给出拒绝原因。
 *
 * @param outcome 增删结果
 * @param rows 一览行，用于把占用者换成标题
 * @param translate 文案函数
 * @returns 失败原因；成功时为空串
 */
export function describeComboIssue(
  outcome: ComboOutcome,
  rows: readonly BindingRow[],
  translate: (key: string) => string,
): string {
  if (outcome.ok) {
    return '';
  }
  if (outcome.issue === 'limit') {
    return translate('keys.issue.limit');
  }
  if (outcome.issue === 'unavailable') {
    return translate('keys.issue.unavailable');
  }
  if (outcome.issue === 'duplicate') {
    return `${outcome.combo} ${translate('keys.issue.duplicate')}`;
  }
  const owner = rows.find((row) => row.actionId === outcome.ownerActionId);
  const ownerLabel = owner === undefined ? (outcome.ownerActionId ?? '') : rowTitle(owner, translate);
  return `${outcome.combo} ${translate('keys.issue.conflict')} ${ownerLabel}`;
}

/**
 * 由一览行生成编辑草稿。
 *
 * @param rows 一览行
 * @returns 每个动作当前生效的组合键
 */
export function draftFromRows(rows: readonly BindingRow[]): CombosDraft {
  const draft = new Map<string, readonly string[]>();
  for (const row of rows) {
    draft.set(row.actionId, row.combos);
  }
  return draft;
}

/**
 * 草稿中某动作的组合键；缺失时回落到该行的生效值。
 *
 * @param draft 编辑草稿
 * @param row 一览行
 * @returns 组合键数组
 */
export function combosInDraft(draft: CombosDraft, row: BindingRow): readonly string[] {
  return draft.get(row.actionId) ?? row.combos;
}

/**
 * 尝试把一个组合键加入某动作。
 *
 * 依次检查每动作上限、同动作重复与相同作用域内的跨动作冲突；
 * 任何一项不通过都不改动草稿。
 *
 * @param rows 一览行
 * @param draft 当前编辑草稿
 * @param actionId 目标动作
 * @param combo 规范化后的组合键
 * @returns 成功时给出新数组，失败时给出原因与占用者
 */
export function addCombo(
  rows: readonly BindingRow[],
  draft: CombosDraft,
  actionId: string,
  combo: string,
): ComboOutcome {
  const target = rows.find((row) => row.actionId === actionId);
  if (target === undefined || target.stale) {
    return { ok: false, issue: 'unavailable', combo, ownerActionId: actionId };
  }
  const current = combosInDraft(draft, target);
  if (current.length >= MAX_COMBOS_PER_ACTION) {
    return { ok: false, issue: 'limit', combo, ownerActionId: null };
  }
  if (current.includes(combo)) {
    return { ok: false, issue: 'duplicate', combo, ownerActionId: actionId };
  }

  for (const row of rows) {
    if (row.actionId === actionId || row.scope !== target.scope) {
      continue;
    }
    const combos = combosInDraft(draft, row);
    if (combos.includes(combo)) {
      return { ok: false, issue: 'conflict', combo, ownerActionId: row.actionId };
    }
  }

  return { ok: true, combos: [...current, combo] };
}

/**
 * 从某动作移除一个组合键；移除最后一个即得到显式不绑定。
 *
 * @param draft 当前编辑草稿
 * @param actionId 目标动作
 * @param combo 要移除的组合键
 * @returns 新的编辑草稿
 */
export function removeCombo(draft: CombosDraft, actionId: string, combo: string): CombosDraft {
  const current = draft.get(actionId) ?? [];
  const next = new Map(draft);
  next.set(
    actionId,
    current.filter((item) => item !== combo),
  );
  return next;
}

/** 两个组合键数组是否逐项相同。 */
function sameCombos(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((combo, index) => combo === right[index]);
}

/**
 * 草稿相对生效表发生变化的动作。
 *
 * `stale` 行不参与保存：它们的动作已不存在，只能删除。
 *
 * @param rows 一览行
 * @param draft 编辑草稿
 * @returns 需要写入的绑定，顺序与一览行一致
 */
export function changedBindings(
  rows: readonly BindingRow[],
  draft: CombosDraft,
): readonly Keybinding[] {
  const changes: Keybinding[] = [];
  for (const row of rows) {
    if (row.stale) {
      continue;
    }
    const combos = combosInDraft(draft, row);
    if (sameCombos(combos, row.combos)) {
      continue;
    }
    changes.push({ action_id: row.actionId, combos: [...combos], scope: row.scope });
  }
  return changes;
}

/**
 * 判断组合键是否为裸 `Ctrl` 组合：只有 `Ctrl` 与主键，没有其它修饰键。
 *
 * @param combo 规范组合键
 * @returns 裸 `Ctrl` 组合为 `true`
 */
export function isBareCtrlCombo(combo: string): boolean {
  const parts = combo.split('+');
  const modifiers = parts.slice(0, -1);
  if (!modifiers.includes('Ctrl')) {
    return false;
  }
  return !modifiers.some((modifier) => modifier !== 'Ctrl');
}

/**
 * 一组组合键中需要提示终端语义被覆盖的裸 `Ctrl` 组合。
 *
 * @param combos 组合键数组
 * @returns 需要确认的裸 `Ctrl` 组合，按原顺序
 */
export function bareCtrlCombos(combos: readonly string[]): readonly string[] {
  return combos.filter((combo) => isBareCtrlCombo(combo));
}
