// 命令面板条目模型：动作与连接两类数据源折成同一形状。
// Ref: TASK-0021 / FR-028、FR-029、DD-0001 4.3.4「命令面板」
//
// 动作条目一律来自动作注册表；连接条目由连接库切片按数据生成。条目 ID 的
// `action:` / `conn:` 前缀与设计一致，后续接入快捷命令与设置项时按同一规则扩展。

import { currentUserBindings, effectiveCombosOf } from '../../actions/bindings';
import type { ActionDescriptor, PlatformId } from '../../actions/registry';
import type { ConnectionView } from '../../types/generated/ConnectionView';
import type { PaletteSearchItem } from './search';

/** 条目来源类型。 */
export type PaletteItemKind = 'action' | 'connection';

/** 动作条目的中间形态；把注册表的平台键位与启用条件折算一次。 */
export interface PaletteActionEntry {
  /** 动作标识 */
  readonly id: string;
  /** 标题文案键 */
  readonly titleKey: string;
  /** 当前平台上的全部组合键，首个用于显示 */
  readonly combos: readonly string[];
  /** 启用条件结论 */
  readonly enabled: boolean;
}

/** 命令面板中的一条可选条目。 */
export interface PaletteItem extends PaletteSearchItem {
  /** 来源类型 */
  readonly kind: PaletteItemKind;
  /** 右侧补充说明；空串表示不显示 */
  readonly detail: string;
  /** 右侧快捷键提示；空串表示不显示 */
  readonly hint: string;
  /** 是否置灰 */
  readonly disabled: boolean;
  /** 置灰原因，已本地化；可用时为空串 */
  readonly reason: string;
  /** 动作标识；连接条目为 `null` */
  readonly actionId: string | null;
  /** 连接标识；动作条目为 `null` */
  readonly connectionId: string | null;
}

/** 构建条目所需的输入。 */
export interface PaletteBuildOptions {
  /** 动作条目 */
  readonly actions: readonly PaletteActionEntry[];
  /** 全量连接 */
  readonly connections: readonly ConnectionView[];
  /** 动作是否已接线；未接线的置灰 */
  readonly isWired: (actionId: string) => boolean;
  /** 平台取值，用于快捷键显示 */
  readonly formatHint: (combo: string) => string;
  /** 文案取值 */
  readonly translate: (key: string) => string;
}

/** 动作条目不可用时的文案键。 */
const REASON_UNWIRED = 'palette.reason.unwired';

/** 启用条件为假时的文案键。 */
const REASON_DISABLED = 'palette.reason.disabled';

/**
 * 把动作注册表折算成面板动作条目。
 *
 * @param descriptors 注册表声明
 * @param platform 当前平台
 * @returns 面板动作条目
 */
export function paletteActions(
  descriptors: readonly ActionDescriptor[],
  platform: PlatformId,
): readonly PaletteActionEntry[] {
  return descriptors.map((descriptor) => {
    const enabled = descriptor.enabledWhen === null ? true : descriptor.enabledWhen();
    return {
      id: descriptor.id,
      titleKey: descriptor.titleKey,
      combos: effectiveCombosOf(descriptor, platform, currentUserBindings()),
      enabled,
    };
  });
}

/** 一条动作条目的置灰原因；可用时返回空串。 */
function actionReason(entry: PaletteActionEntry, isWired: (actionId: string) => boolean): string {
  if (!entry.enabled) {
    return REASON_DISABLED;
  }
  if (!isWired(entry.id)) {
    return REASON_UNWIRED;
  }
  return '';
}

/** 连接的补充说明：用户名、主机与端口。 */
function connectionDetail(row: ConnectionView): string {
  return `${row.user}@${row.host}:${row.port}`;
}

/**
 * 构建命令面板条目：动作在前，连接在后。
 *
 * @param options 动作、连接、接线判定、快捷键格式化与文案
 * @returns 面板条目；顺序即同层级下的默认顺序
 */
export function buildPaletteItems(options: PaletteBuildOptions): readonly PaletteItem[] {
  const items: PaletteItem[] = [];

  for (const entry of options.actions) {
    const reasonKey = actionReason(entry, options.isWired);
    const first = entry.combos[0];
    items.push({
      id: `action:${entry.id}`,
      kind: 'action',
      label: options.translate(entry.titleKey),
      keywords: [entry.id],
      detail: '',
      hint: first === undefined ? '' : options.formatHint(first),
      disabled: reasonKey !== '',
      reason: reasonKey === '' ? '' : options.translate(reasonKey),
      actionId: entry.id,
      connectionId: null,
    });
  }

  for (const row of options.connections) {
    items.push({
      id: `conn:${row.id}`,
      kind: 'connection',
      label: row.name,
      keywords: [row.host, row.user],
      detail: connectionDetail(row),
      hint: '',
      disabled: false,
      reason: '',
      actionId: null,
      connectionId: row.id,
    });
  }

  return items;
}
