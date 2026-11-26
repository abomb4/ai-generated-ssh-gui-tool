// 菜单模型：由动作注册表生成六个一级菜单、直接条目与二级子菜单。
// Ref: TASK-0017 / FR-034、FR-038、DD-0001 4.3.4
//
// 模型只描述结构与状态，不渲染、不执行动作；菜单栏与右键菜单在 PU-016 消费它。
// 直接条目排在二级子菜单之前，子菜单按在注册表中首次出现的顺序排列。

import { isActionWired } from './invoke';
import { ACTION_DESCRIPTORS, MENU_ORDER, defaultCombosFor } from './registry';
import type { ActionDescriptor, MenuId, PlatformId, SubmenuId } from './registry';

/** 菜单中的一条动作。 */
export interface MenuActionModel {
  /** 动作标识 */
  readonly actionId: string;
  /** 标题文案键 */
  readonly titleKey: string;
  /** 当前平台上的出厂组合键，供菜单右侧提示 */
  readonly combos: readonly string[];
  /** 当前状态下是否可用；不可用置灰但不隐藏 */
  readonly enabled: boolean;
  /** 启用且已接线；渲染层据此置灰 */
  readonly available: boolean;
  /** 勾选态；`null` 表示没有勾选语义 */
  readonly checked: boolean | null;
}

/** 一个二级子菜单。 */
export interface MenuSubmenuModel {
  readonly submenu: SubmenuId;
  /** 子菜单标题文案键 */
  readonly titleKey: string;
  readonly items: readonly MenuActionModel[];
}

/** 一个一级菜单。 */
export interface MenuModel {
  readonly menu: MenuId;
  /** 一级菜单标题文案键 */
  readonly titleKey: string;
  /** 直接挂在一级菜单下的条目 */
  readonly direct: readonly MenuActionModel[];
  /** 二级子菜单 */
  readonly submenus: readonly MenuSubmenuModel[];
}

/** 浏览器 UA 中标识 macOS 与 Linux 的片段。 */
const MAC_UA_TOKEN = 'Mac';
const LINUX_UA_TOKEN = 'Linux';

/** 推断当前平台；宿主在 S9 前不注入平台信息。 */
export function currentPlatform(): PlatformId {
  if (typeof navigator === 'undefined') {
    return 'windows';
  }
  const userAgent = navigator.userAgent;
  if (userAgent.includes(MAC_UA_TOKEN)) {
    return 'macos';
  }
  if (userAgent.includes(LINUX_UA_TOKEN)) {
    return 'linux';
  }
  return 'windows';
}

/** 子菜单标题文案键。 */
export function submenuTitleKey(submenu: SubmenuId): string {
  return `menu.sub.${submenu}`;
}

/** 把一条动作声明折算成菜单条目。 */
function toMenuItem(descriptor: ActionDescriptor, platform: PlatformId): MenuActionModel {
  const enabled = descriptor.enabledWhen === null ? true : descriptor.enabledWhen();
  return {
    actionId: descriptor.id,
    titleKey: descriptor.titleKey,
    combos: defaultCombosFor(descriptor, platform),
    enabled,
    available: enabled && isActionWired(descriptor.id),
    checked: descriptor.checkedWhen === null ? null : descriptor.checkedWhen(),
  };
}

/** 构建单个一级菜单。 */
function buildMenu(menu: MenuId, platform: PlatformId): MenuModel {
  const direct: MenuActionModel[] = [];
  const submenuOrder: SubmenuId[] = [];
  const submenuItems = new Map<SubmenuId, MenuActionModel[]>();

  for (const descriptor of ACTION_DESCRIPTORS) {
    const placement = descriptor.menu;
    if (placement === null || placement.menu !== menu) {
      continue;
    }
    const item = toMenuItem(descriptor, platform);
    if (placement.submenu === null) {
      direct.push(item);
      continue;
    }
    const existing = submenuItems.get(placement.submenu);
    if (existing === undefined) {
      submenuOrder.push(placement.submenu);
      submenuItems.set(placement.submenu, [item]);
      continue;
    }
    existing.push(item);
  }

  const submenus = submenuOrder.map((submenu) => ({
    submenu,
    titleKey: submenuTitleKey(submenu),
    items: submenuItems.get(submenu) ?? [],
  }));

  return { menu, titleKey: `menu.${menu}`, direct, submenus };
}

/** 按固定顺序构建六个菜单；状态在调用时读取一次。 */
export function buildMenuModel(platform: PlatformId = currentPlatform()): readonly MenuModel[] {
  return MENU_ORDER.map((menu) => buildMenu(menu, platform));
}

/** macOS 上修饰键的显示符号；存储形式不变，只影响显示。 */
const MACOS_MODIFIER_SYMBOLS: Readonly<Record<string, string>> = {
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
  Meta: '⌘',
};

/**
 * 把规范组合键折成当前平台上的显示形式。
 *
 * @param combo 规范形式，如 `Ctrl+Shift+W`
 * @param platform 目标平台；缺省取当前平台
 * @returns 显示形式；macOS 用符号，其余平台原样返回
 */
export function formatCombo(combo: string, platform: PlatformId = currentPlatform()): string {
  if (platform !== 'macos') {
    return combo;
  }
  const parts = combo.split('+');
  const symbols = parts.map((part) => MACOS_MODIFIER_SYMBOLS[part] ?? part);
  return symbols.join('');
}
