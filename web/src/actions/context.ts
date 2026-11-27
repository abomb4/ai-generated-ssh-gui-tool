// 右键菜单模型：按目标类型从动作注册表生成条目，不另写回调或条目表。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.4
//
// 成员只有一处定义：每条动作的 `contexts`。本文件只按目标类型过滤注册表，
// 再用顺序数组决定显示次序——新增右键成员改注册表一处即可（RV-0005 R-001）。
// 目标相关的可用性由调用方给出事实（facts），模型只负责折算，判定规则不散落到视图。
//
// 首版落地标签、分屏、连接行、分组行与终端五类目标；文件列表的 `file` 目标
// 已由注册表声明，渲染随 S8 落地。

import { t } from '../locales';
import type { ActionMenuEntry } from '../shell/menu/menu';
import { currentUserBindings, effectiveCombosOf } from './bindings';
import { isActionWired } from './invoke';
import { currentPlatform, formatCombo } from './menu';
import { ACTION_DESCRIPTORS } from './registry';
import type { ActionDescriptor, ContextTarget, PlatformId } from './registry';

/** 菜单里的一条右键动作。 */
export interface ContextActionModel {
  /** 动作标识 */
  readonly actionId: string;
  /** 标题文案键 */
  readonly titleKey: string;
  /** 当前平台上的出厂组合键 */
  readonly combos: readonly string[];
  /** 注册表启用条件与目标事实共同决定的结果 */
  readonly enabled: boolean;
  /** 启用且已有实现；渲染层据此置灰 */
  readonly available: boolean;
  /** 勾选态；`null` 表示没有勾选语义 */
  readonly checked: boolean | null;
}

/** 一个目标的右键菜单模型。 */
export interface ContextMenuModel {
  readonly target: ContextTarget;
  readonly items: readonly ContextActionModel[];
}

/** 标签右键所需的事实。 */
export interface TabContextFacts {
  /** 被右键的标签是否就是该分屏的激活标签 */
  readonly hasActiveTab: boolean;
  /** 该会话是否处于可重连状态 */
  readonly reconnectable: boolean;
  /** 该分屏是否不止一个标签 */
  readonly otherTabs: boolean;
}

/** 分屏右键所需的事实。 */
export interface SplitContextFacts {
  /** 该分屏是否有激活标签 */
  readonly hasActiveTab: boolean;
  /** 窗口内是否不止一个分屏 */
  readonly canCloseGroup: boolean;
}

/** 分组右键所需的事实。 */
export interface GroupContextFacts {
  /** 被右键的是否为具体分组；连接树空白区为 `false` */
  readonly hasGroup: boolean;
}

/** 构建选项；平台默认取当前界面平台。 */
export interface ContextBuildOptions {
  readonly platform?: PlatformId;
}

/**
 * 标签右键的显示顺序，见 `DD-0001` 4.3.2「标签右键菜单」。
 *
 * 只决定次序，成员以注册表的 `contexts` 为准；成员缺项由 `context.test.ts` 守护。
 */
const TAB_ORDER: readonly string[] = [
  'session.reconnect',
  'win.move-tab-to-new-window',
  'session.rename-tab',
  'split.left',
  'split.right',
  'split.up',
  'split.down',
  'session.close-tab',
  'session.close-other-tabs',
];

/** 分屏右键的显示顺序，见 `DD-0001` 4.3.4 动作表。 */
const SPLIT_ORDER: readonly string[] = [
  'split.left',
  'split.right',
  'split.up',
  'split.down',
  'split.close',
];

/** 终端右键的显示顺序，见 `DD-0001` 4.3.4 动作表。 */
const TERMINAL_ORDER: readonly string[] = ['term.copy', 'term.paste', 'term.select-all'];

/** 单条连接上的显示顺序，见 `DD-0001` 4.3.4 动作表。 */
const CONNECTION_ORDER: readonly string[] = [
  'conn.edit',
  'conn.duplicate',
  'conn.delete',
  'conn.move-to-group',
];

/** 分组上的显示顺序；连接树空白区只留新建分组，其余由事实置灰。 */
const GROUP_ORDER: readonly string[] = ['conn.new-group', 'conn.rename-group', 'conn.delete-group'];

/** 注册表给出的启用条件；没有条件视为可用。 */
function baseEnabled(descriptor: ActionDescriptor): boolean {
  if (descriptor.enabledWhen === null) {
    return true;
  }
  return descriptor.enabledWhen();
}

/** 注册表给出的勾选条件；没有条件视为无勾选语义。 */
function baseChecked(descriptor: ActionDescriptor): boolean | null {
  if (descriptor.checkedWhen === null) {
    return null;
  }
  return descriptor.checkedWhen();
}

/** 成员在显示顺序中的位次；不在顺序表内的排到最后。 */
function rankIn(order: readonly string[], actionId: string): number {
  const index = order.indexOf(actionId);
  if (index < 0) {
    return order.length;
  }
  return index;
}

/** 按目标取成员并按顺序表排序；顺序表缺项时保留注册表声明次序。 */
function membersOf(target: ContextTarget, order: readonly string[]): readonly ActionDescriptor[] {
  const members = ACTION_DESCRIPTORS.filter((descriptor) => descriptor.contexts.includes(target));
  const ordered = [...members];
  ordered.sort((left, right) => rankIn(order, left.id) - rankIn(order, right.id));
  return ordered;
}

/** 生成条目：成员来自注册表，可用性由启用条件与调用方事实折算。 */
function buildItems(
  target: ContextTarget,
  order: readonly string[],
  overrides: Readonly<Record<string, boolean>>,
  platform: PlatformId,
): readonly ContextActionModel[] {
  const items: ContextActionModel[] = [];
  for (const descriptor of membersOf(target, order)) {
    const override = overrides[descriptor.id];
    const enabled = override === undefined ? baseEnabled(descriptor) : override;
    items.push({
      actionId: descriptor.id,
      titleKey: descriptor.titleKey,
      combos: effectiveCombosOf(descriptor, platform, currentUserBindings()),
      enabled,
      available: enabled && isActionWired(descriptor.id),
      checked: baseChecked(descriptor),
    });
  }
  return items;
}

/**
 * 生成标签右键菜单。
 *
 * @param facts 被右键标签与所在分屏的事实
 * @param options 构建选项
 * @returns 标签右键菜单模型
 */
export function buildTabContextModel(
  facts: TabContextFacts,
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  const overrides: Record<string, boolean> = {
    'session.reconnect': facts.reconnectable,
    'win.move-tab-to-new-window': facts.hasActiveTab,
    'session.rename-tab': facts.hasActiveTab,
    'session.close-tab': facts.hasActiveTab,
    'session.close-other-tabs': facts.otherTabs,
    'split.left': facts.hasActiveTab,
    'split.right': facts.hasActiveTab,
    'split.up': facts.hasActiveTab,
    'split.down': facts.hasActiveTab,
  };
  return { target: 'tab', items: buildItems('tab', TAB_ORDER, overrides, platform) };
}

/**
 * 生成分屏右键菜单。
 *
 * @param facts 被右键分屏的事实
 * @param options 构建选项
 * @returns 分屏右键菜单模型
 */
export function buildSplitContextModel(
  facts: SplitContextFacts,
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  const overrides: Record<string, boolean> = {
    'split.left': facts.hasActiveTab,
    'split.right': facts.hasActiveTab,
    'split.up': facts.hasActiveTab,
    'split.down': facts.hasActiveTab,
    'split.close': facts.canCloseGroup,
  };
  return { target: 'split', items: buildItems('split', SPLIT_ORDER, overrides, platform) };
}

/**
 * 生成连接行右键菜单。
 *
 * @param options 构建选项
 * @returns 连接行右键菜单模型
 */
export function buildConnectionContextModel(
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  return { target: 'connection', items: buildItems('connection', CONNECTION_ORDER, {}, platform) };
}

/**
 * 生成分组右键菜单；连接树空白区用 `hasGroup` 为假，重命名与删除置灰。
 *
 * @param facts 目标是否为具体分组
 * @param options 构建选项
 * @returns 分组右键菜单模型
 */
export function buildGroupContextModel(
  facts: GroupContextFacts,
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  const overrides: Record<string, boolean> = {
    'conn.rename-group': facts.hasGroup,
    'conn.delete-group': facts.hasGroup,
  };
  return { target: 'group', items: buildItems('group', GROUP_ORDER, overrides, platform) };
}

/**
 * 生成终端右键菜单。
 *
 * @param options 构建选项
 * @returns 终端右键菜单模型
 */
export function buildTerminalContextModel(
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  return { target: 'terminal', items: buildItems('terminal', TERMINAL_ORDER, {}, platform) };
}

/**
 * 把右键模型折算成菜单宿主的条目。
 *
 * @param model 右键菜单模型
 * @returns 可直接传给 `openMenu` 的条目；每项只携带动作标识，不携带回调
 */
export function contextMenuEntries(model: ContextMenuModel): readonly ActionMenuEntry[] {
  return model.items.map((item) => {
    const first = item.combos[0];
    return {
      actionId: item.actionId,
      label: t(item.titleKey),
      hint: first === undefined ? '' : formatCombo(first),
      checked: item.checked,
      disabled: !item.available,
    };
  });
}
