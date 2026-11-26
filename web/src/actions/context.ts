// 右键菜单模型：按目标类型从动作注册表生成条目，不另写回调或条目表。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.3.4
//
// 首版四类目标：标签、分屏、连接清单、终端；文件列表、面板页签与工具栏
// 随 S7、S8 落地时在注册表的 `contexts` 上追加归属即可。
// 目标相关的可用性由调用方给出事实（facts），模型只负责折算，判定规则不散落到视图。

import { t } from '../locales';
import type { ActionMenuEntry } from '../shell/menu/menu';
import { isActionWired } from './invoke';
import { currentPlatform, formatCombo } from './menu';
import { ACTION_DESCRIPTORS, defaultCombosFor } from './registry';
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
  /** 窗口内是否不止一个分屏 */
  readonly canCloseGroup: boolean;
}

/** 分屏右键所需的事实。 */
export interface SplitContextFacts {
  /** 该分屏是否有激活标签 */
  readonly hasActiveTab: boolean;
  /** 窗口内是否不止一个分屏 */
  readonly canCloseGroup: boolean;
}

/** 连接清单右键的目标类型。 */
export type ConnectionContextKind = 'connection' | 'group' | 'root';

/** 构建选项；平台默认取当前界面平台。 */
export interface ContextBuildOptions {
  readonly platform?: PlatformId;
}

/** 标签右键的固定顺序，见 `DD-0001` 4.3.2「标签右键菜单」。 */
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

/** 分屏右键的固定顺序，见 `DD-0001` 4.3.4 动作表。 */
const SPLIT_ORDER: readonly string[] = [
  'split.left',
  'split.right',
  'split.up',
  'split.down',
  'split.close',
];

/** 终端右键的固定顺序，见 `DD-0001` 4.3.4 动作表。 */
const TERMINAL_ORDER: readonly string[] = ['term.copy', 'term.paste', 'term.select-all'];

/** 单条连接上的右键条目，见 `DD-0001` 4.3.4 动作表。 */
const CONNECTION_ORDER: readonly string[] = [
  'conn.edit',
  'conn.duplicate',
  'conn.delete',
  'conn.move-to-group',
];

/** 分组上的右键条目；根位置只保留新建分组。 */
const GROUP_ORDER: readonly string[] = ['conn.new-group', 'conn.rename-group', 'conn.delete-group'];

/** 按标识索引的声明表；注册表只读，构建一次即可。 */
const DESCRIPTORS_BY_ID: ReadonlyMap<string, ActionDescriptor> = new Map(
  ACTION_DESCRIPTORS.map((descriptor) => [descriptor.id, descriptor]),
);

/** 取一条声明。 */
function descriptorOf(actionId: string): ActionDescriptor | null {
  const descriptor = DESCRIPTORS_BY_ID.get(actionId);
  return descriptor ?? null;
}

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

/** 按给定顺序生成条目；缺失的标识跳过，不抛异常。 */
function buildItems(
  order: readonly string[],
  overrides: Readonly<Record<string, boolean>>,
  platform: PlatformId,
): readonly ContextActionModel[] {
  const items: ContextActionModel[] = [];
  for (const actionId of order) {
    const descriptor = descriptorOf(actionId);
    if (descriptor === null) {
      continue;
    }
    const override = overrides[actionId];
    const enabled = override === undefined ? baseEnabled(descriptor) : override;
    items.push({
      actionId,
      titleKey: descriptor.titleKey,
      combos: defaultCombosFor(descriptor, platform),
      enabled,
      available: enabled && isActionWired(actionId),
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
    'split.left': facts.hasActiveTab,
    'split.right': facts.hasActiveTab,
    'split.up': facts.hasActiveTab,
    'split.down': facts.hasActiveTab,
    'session.close-tab': facts.hasActiveTab,
    'session.close-other-tabs': facts.otherTabs,
    'split.close': facts.canCloseGroup,
  };
  return { target: 'tab', items: buildItems(TAB_ORDER, overrides, platform) };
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
  return { target: 'split', items: buildItems(SPLIT_ORDER, overrides, platform) };
}

/**
 * 生成连接清单右键菜单。
 *
 * @param kind 被右键的目标类型
 * @param options 构建选项
 * @returns 连接清单右键菜单模型
 */
export function buildConnectionContextModel(
  kind: ConnectionContextKind,
  options: ContextBuildOptions = {},
): ContextMenuModel {
  const platform = options.platform ?? currentPlatform();
  let order = GROUP_ORDER;
  if (kind === 'connection') {
    order = CONNECTION_ORDER;
  } else if (kind === 'root') {
    order = [GROUP_ORDER[0] ?? 'conn.new-group'];
  }
  return { target: 'connection', items: buildItems(order, {}, platform) };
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
  return { target: 'terminal', items: buildItems(TERMINAL_ORDER, {}, platform) };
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
