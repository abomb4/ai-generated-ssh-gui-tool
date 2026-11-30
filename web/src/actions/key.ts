// 按键解析：组合键归一、平台值来源、五级归属判定与全局按键路由。
// Ref: TASK-0020 / FR-033、DD-0001 4.3.4「组合键的规范形式」「按键解析顺序」
//
// 解析顺序从高到低（命中即停）：输入法组合 → 终端内 Ctrl+C → 用户绑定 →
// 终端内裸 Ctrl 下发 → 出厂绑定 → 默认行为。组合键只有一种规范写法，
// 注册表、用户绑定、冲突检测与比较都用它，显示才按平台本地化。
//
// 解析函数不读隐式全局：注册表、是否已接线与用户绑定由调用方注入；
// 安装到窗口的一层只负责取焦点、选区与平台并执行结果。

import { hasSelectionInFocus } from '../shell/terminal/controllers';
import { isBareCtrlChord, isCopyChord } from '../shell/terminal/keys';
import type { KeyChord } from '../shell/terminal/keys';
import { invokeAction, isActionWired } from './invoke';
import { ACTION_DESCRIPTORS, defaultCombosFor } from './registry';
import type { ActionDescriptor, ActionScope, PlatformId } from './registry';

/** 焦点区域；`panel` 覆盖左右底三块面板，具体是哪块由面板作用域条件再收窄。 */
export type FocusArea = 'pane' | 'panel' | 'toolbar' | 'dialog' | 'none';

/** 组合键来源：用户绑定优先于出厂绑定。 */
export type KeySource = 'user' | 'factory';

/** 一次按键的归属结论。 */
export type KeyResolution =
  | {
      readonly kind: 'action';
      readonly actionId: string;
      readonly source: KeySource;
      readonly combo: string;
    }
  | { readonly kind: 'copy'; readonly combo: string }
  | { readonly kind: 'terminal'; readonly reason: 'ime' | 'interrupt' | 'bare-ctrl' }
  | { readonly kind: 'default' };

/** 参与解析的按键字段；`code` 是物理键位。 */
export interface KeyEventLike extends KeyChord {
  readonly code: string;
  readonly isComposing?: boolean;
}

/** 解析时注入的绑定来源。 */
export interface KeyBindingDeps {
  readonly descriptors: readonly ActionDescriptor[];
  readonly isWired: (actionId: string) => boolean;
}

/** 解析所需的运行期上下文。 */
export interface KeyContext {
  readonly focus: FocusArea;
  readonly imeActive: boolean;
  readonly hasSelection: boolean;
  readonly platform: PlatformId;
  readonly userBindings: ReadonlyMap<string, readonly string[]>;
  /** 已有用户条目的动作；出厂绑定对这些动作不再生效，显式解绑也不回落 */
  readonly overridden?: ReadonlySet<string>;
  readonly deps: KeyBindingDeps;
}

/** 运行期默认依赖：注册表全量声明与「是否已接线」。 */
export const APP_KEY_DEPS: KeyBindingDeps = Object.freeze({
  descriptors: ACTION_DESCRIPTORS,
  isWired: isActionWired,
});

/** 宿主平台值；`null` 表示尚未从 `app_info` 取得。 */
let hostPlatform: PlatformId | null = null;

/** 主键识别：物理键位里的字母、主键区数字与功能键。 */
const LETTER_CODE_PATTERN = /^Key([A-Z])$/;
const DIGIT_CODE_PATTERN = /^Digit([0-9])$/;
const FUNCTION_KEY_PATTERN = /^F([1-9]|1[0-9]|2[0-4])$/;

/** 修饰键的规范顺序；解析与比较都按这一顺序。 */
const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;

/** 修饰键类型，取自规范顺序。 */
type Modifier = (typeof MODIFIER_ORDER)[number];

/** 修饰键名称与别名，统一收成规范名。 */
const MODIFIER_ALIASES: ReadonlyMap<string, Modifier> = new Map<string, Modifier>([
  ['CTRL', 'Ctrl'],
  ['CONTROL', 'Ctrl'],
  ['ALT', 'Alt'],
  ['OPTION', 'Alt'],
  ['OPT', 'Alt'],
  ['SHIFT', 'Shift'],
  ['META', 'Meta'],
  ['CMD', 'Meta'],
  ['COMMAND', 'Meta'],
  ['WIN', 'Meta'],
  ['SUPER', 'Meta'],
]);

/** 具名主键；与 `DD-0001` 4.3.4 的清单一致。 */
const NAMED_KEYS: readonly string[] = [
  'Up',
  'Down',
  'Left',
  'Right',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'Delete',
  'Tab',
  'Enter',
  'Space',
  'Escape',
  'Backspace',
];

/** 符号主键，一律按物理键位命名。 */
const SYMBOL_KEYS: readonly string[] = [
  'Comma',
  'Period',
  'Slash',
  'Backslash',
  'Minus',
  'Equal',
  'Semicolon',
  'Quote',
  'BracketLeft',
  'BracketRight',
  'Backquote',
];

/** `KeyboardEvent.code` 到具名主键的映射（不含字母、数字与功能键）。 */
const CODE_TO_KEY: ReadonlyMap<string, string> = new Map([
  ['ArrowUp', 'Up'],
  ['ArrowDown', 'Down'],
  ['ArrowLeft', 'Left'],
  ['ArrowRight', 'Right'],
  ['Home', 'Home'],
  ['End', 'End'],
  ['PageUp', 'PageUp'],
  ['PageDown', 'PageDown'],
  ['Insert', 'Insert'],
  ['Delete', 'Delete'],
  ['Tab', 'Tab'],
  ['Enter', 'Enter'],
  ['Space', 'Space'],
  ['Escape', 'Escape'],
  ['Backspace', 'Backspace'],
  ['Comma', 'Comma'],
  ['Period', 'Period'],
  ['Slash', 'Slash'],
  ['Backslash', 'Backslash'],
  ['Minus', 'Minus'],
  ['Equal', 'Equal'],
  ['Semicolon', 'Semicolon'],
  ['Quote', 'Quote'],
  ['BracketLeft', 'BracketLeft'],
  ['BracketRight', 'BracketRight'],
  ['Backquote', 'Backquote'],
]);

/** 把主键清单折成「大写名 → 规范名」的查表项。 */
function aliasEntries(names: readonly string[]): readonly (readonly [string, string])[] {
  return names.map((name) => [name.toUpperCase(), name] as const);
}

/** 字符串写法里的主键别名；含符号字面量。 */
const KEY_ALIASES: ReadonlyMap<string, string> = new Map([
  ...aliasEntries(NAMED_KEYS),
  ...aliasEntries(SYMBOL_KEYS),
  ['ESC', 'Escape'],
  ['RETURN', 'Enter'],
  ['DEL', 'Delete'],
  ['INS', 'Insert'],
  ['PGUP', 'PageUp'],
  ['PGDN', 'PageDown'],
  ['SPACEBAR', 'Space'],
  [',', 'Comma'],
  ['.', 'Period'],
  ['/', 'Slash'],
  ['\\', 'Backslash'],
  ['-', 'Minus'],
  ['=', 'Equal'],
  [';', 'Semicolon'],
  ["'", 'Quote'],
  ['[', 'BracketLeft'],
  [']', 'BracketRight'],
  ['`', 'Backquote'],
]);

/** 平台值缺失时的兜底平台。 */
const FALLBACK_PLATFORM: PlatformId = 'windows';

/** 浏览器 UA 中标识 macOS 与 Linux 的片段，仅用于宿主值缺失时兜底。 */
const MAC_UA_TOKEN = 'Mac';
const LINUX_UA_TOKEN = 'Linux';

/** 终端区标记；终端视图在 DOM 上打这个属性，焦点判定据此识别窗格区。 */
const PANE_SELECTOR = '[data-focus-area="pane"]';

/** 面板标记；三块面板的外壳都带这个属性。 */
const PANEL_SELECTOR = '[data-focus-area="panel"]';

/** 工具栏标记；工具栏外壳带这个属性。 */
const TOOLBAR_SELECTOR = '[data-focus-area="toolbar"]';

/** 对话框标记；对话框打开期间焦点恒为 `dialog`。 */
const DIALOG_SELECTOR = '[role="dialog"]';

/** 复制动作标识；`Ctrl+C` 有选区时走这一条。 */
const COPY_ACTION_ID = 'term.copy';

/** 窗格聚焦时允许的作用域；顺序即优先级，从高到低。 */
const SCOPES_PANE: readonly ActionScope[] = ['terminal', 'window', 'global'];

/** 面板聚焦时允许的作用域。 */
const SCOPES_PANEL: readonly ActionScope[] = ['panel', 'window', 'global'];

/** 工具栏聚焦时允许的作用域。 */
const SCOPES_TOOLBAR: readonly ActionScope[] = ['window', 'global'];

/** 焦点不在任何已标记区域时仍允许窗口级动作，面板与终端作用域不生效。 */
const SCOPES_NONE: readonly ActionScope[] = ['window', 'global'];

/** 对话框打开时只剩全局动作。 */
const SCOPES_GLOBAL: readonly ActionScope[] = ['global'];

/**
 * 设置宿主平台值。
 *
 * @param value `app_info.platform`；未知或缺失时传 `null`，回落到 UA 兜底
 */
export function setHostPlatform(value: string | null): void {
  hostPlatform = toPlatformId(value);
}

/** 把宿主返回的字符串收窄为平台标识；未知值返回 `null`。 */
function toPlatformId(value: string | null): PlatformId | null {
  if (value === 'windows') {
    return 'windows';
  }
  if (value === 'macos') {
    return 'macos';
  }
  if (value === 'linux') {
    return 'linux';
  }
  return null;
}

/**
 * 当前平台。
 *
 * 优先用宿主 `app_info` 的值；宿主值缺失时按 UA 兜底，S9 启动链路接入后删除兜底。
 *
 * @returns 平台标识
 */
export function currentPlatform(): PlatformId {
  if (hostPlatform !== null) {
    return hostPlatform;
  }
  if (typeof navigator === 'undefined') {
    return FALLBACK_PLATFORM;
  }
  const userAgent = navigator.userAgent;
  if (userAgent.includes(MAC_UA_TOKEN)) {
    return 'macos';
  }
  if (userAgent.includes(LINUX_UA_TOKEN)) {
    return 'linux';
  }
  return FALLBACK_PLATFORM;
}

/** 从物理键位取主键规范名；不在清单内返回 `null`。 */
function keyFromCode(code: string): string | null {
  if (code === '') {
    return null;
  }
  const letter = LETTER_CODE_PATTERN.exec(code);
  if (letter !== null) {
    return letter[1] ?? null;
  }
  const digit = DIGIT_CODE_PATTERN.exec(code);
  if (digit !== null) {
    return digit[1] ?? null;
  }
  if (FUNCTION_KEY_PATTERN.test(code)) {
    return code;
  }
  return CODE_TO_KEY.get(code) ?? null;
}

/** 把写法里的主键折算成规范名；无法识别返回 `null`。 */
function canonicalKey(token: string): string | null {
  if (token === '') {
    return null;
  }
  const upper = token.toUpperCase();
  if (upper.length !== 1) {
    if (FUNCTION_KEY_PATTERN.test(upper)) {
      return upper;
    }
    return KEY_ALIASES.get(upper) ?? null;
  }
  if (upper >= 'A' && upper <= 'Z') {
    return upper;
  }
  if (upper >= '0' && upper <= '9') {
    return upper;
  }
  return KEY_ALIASES.get(upper) ?? null;
}

/** 装配规范写法；裸主键只允许功能键。 */
function buildCombo(modifiers: readonly string[], key: string): string | null {
  if (modifiers.length === 0 && !FUNCTION_KEY_PATTERN.test(key)) {
    return null;
  }
  const parts = [...modifiers, key];
  return parts.join('+');
}

/**
 * 把任意写法归一为规范形式。
 *
 * 修饰键去重并按固定顺序重排，主键按物理键位命名，字母不区分大小写；
 * 只有修饰键、主键不在清单内或裸主键不是功能键时返回 `null`。
 *
 * @param text 组合键写法，如 `Shift+Ctrl+W`
 * @returns 规范形式，如 `Ctrl+Shift+W`；无法归一为 `null`
 */
export function normalizeCombo(text: string): string | null {
  const parts = text.trim().split('+');
  const keyToken = (parts[parts.length - 1] ?? '').trim();
  const key = canonicalKey(keyToken);
  if (key === null) {
    return null;
  }
  const modifiers: Modifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = MODIFIER_ALIASES.get(part.trim().toUpperCase());
    if (modifier === undefined) {
      return null;
    }
    if (!modifiers.includes(modifier)) {
      modifiers.push(modifier);
    }
  }
  modifiers.sort((left, right) => MODIFIER_ORDER.indexOf(left) - MODIFIER_ORDER.indexOf(right));
  return buildCombo(modifiers, key);
}

/** 读取按键上的修饰键，按规范顺序排列。 */
function modifiersFromEvent(event: KeyChord): readonly Modifier[] {
  const modifiers: Modifier[] = [];
  if (event.ctrlKey) {
    modifiers.push('Ctrl');
  }
  if (event.altKey) {
    modifiers.push('Alt');
  }
  if (event.shiftKey) {
    modifiers.push('Shift');
  }
  if (event.metaKey) {
    modifiers.push('Meta');
  }
  return modifiers;
}

/**
 * 把一次按键事件折算成规范组合键。
 *
 * 只认 `keydown`；主键取 `KeyboardEvent.code`，无法归一或裸主键不是功能键时返回 `null`。
 *
 * @param event 按键事件
 * @returns 规范形式；不属于组合键或无法归一为 `null`
 */
export function comboFromEvent(event: KeyEventLike): string | null {
  if (event.type !== 'keydown') {
    return null;
  }
  const key = keyFromCode(event.code);
  if (key === null) {
    return null;
  }
  return buildCombo(modifiersFromEvent(event), key);
}

/** 焦点区域允许命中的作用域，按优先级排列。 */
function scopesForFocus(focus: FocusArea): readonly ActionScope[] {
  switch (focus) {
    case 'pane':
      return SCOPES_PANE;
    case 'panel':
      return SCOPES_PANEL;
    case 'toolbar':
      return SCOPES_TOOLBAR;
    case 'none':
      return SCOPES_NONE;
    case 'dialog':
      return SCOPES_GLOBAL;
    default:
      return SCOPES_GLOBAL;
  }
}

/** 动作当前是否可执行：已接线且启用条件成立。 */
function isUsable(descriptor: ActionDescriptor, deps: KeyBindingDeps): boolean {
  if (!deps.isWired(descriptor.id)) {
    return false;
  }
  if (descriptor.enabledWhen === null) {
    return true;
  }
  return descriptor.enabledWhen();
}

/** 取某条动作在指定来源下的组合键。 */
function combosOf(
  descriptor: ActionDescriptor,
  source: KeySource,
  context: KeyContext,
): readonly string[] {
  if (source === 'user') {
    return context.userBindings.get(descriptor.id) ?? [];
  }
  return defaultCombosFor(descriptor, context.platform);
}

/** 在允许的作用域内按优先级查一条绑定。 */
function findAction(
  combo: string,
  scopes: readonly ActionScope[],
  source: KeySource,
  context: KeyContext,
): KeyResolution | null {
  for (const scope of scopes) {
    for (const descriptor of context.deps.descriptors) {
      if (descriptor.scope !== scope) {
        continue;
      }
      if (source === 'factory' && context.overridden?.has(descriptor.id) === true) {
        continue;
      }
      const combos = combosOf(descriptor, source, context);
      if (!combos.includes(combo)) {
        continue;
      }
      if (!isUsable(descriptor, context.deps)) {
        continue;
      }
      return { kind: 'action', actionId: descriptor.id, source, combo };
    }
  }
  return null;
}

/**
 * 解析一次按键的归属。
 *
 * @param event 按键事件
 * @param context 焦点、IME 状态、选区、平台、用户绑定与注册表依赖
 * @returns 归属结论；`action` 与 `copy` 需要阻止默认行为，其余交回终端或浏览器
 */
export function resolveKey(event: KeyEventLike, context: KeyContext): KeyResolution {
  if (context.imeActive || event.isComposing === true) {
    return { kind: 'terminal', reason: 'ime' };
  }
  const combo = comboFromEvent(event);
  if (combo === null) {
    return { kind: 'default' };
  }
  const terminalFocused = context.focus === 'pane';
  if (terminalFocused && isCopyChord(event)) {
    if (context.hasSelection) {
      return { kind: 'copy', combo };
    }
    return { kind: 'terminal', reason: 'interrupt' };
  }
  const scopes = scopesForFocus(context.focus);
  const userHit = findAction(combo, scopes, 'user', context);
  if (userHit !== null) {
    return userHit;
  }
  if (terminalFocused && isBareCtrlChord(event)) {
    return { kind: 'terminal', reason: 'bare-ctrl' };
  }
  const factoryHit = findAction(combo, scopes, 'factory', context);
  if (factoryHit !== null) {
    return factoryHit;
  }
  return { kind: 'default' };
}

/**
 * 判断解析结果是否需要阻止浏览器与终端的默认行为。
 *
 * @param resolution 解析结论
 * @returns 动作用户显式触发或复制选区时为 `true`
 */
export function isHandled(resolution: KeyResolution): boolean {
  return resolution.kind === 'action' || resolution.kind === 'copy';
}

/** 焦点探测事实；DOM 采集与归类分开，纯函数部分可独立用例。 */
export interface FocusProbe {
  /** 是否有对话框打开 */
  readonly dialogOpen: boolean;
  /** 焦点是否在窗格区 */
  readonly inPane: boolean;
  /** 焦点是否在面板内 */
  readonly inPanel: boolean;
  /** 焦点是否在工具栏内 */
  readonly inToolbar: boolean;
}

/**
 * 按探测事实归类焦点区域。
 *
 * 优先级：对话框高于一切；窗格区高于面板与工具栏；都未命中为 `none`，
 * 不再用 `panel` 兜底，避免面板作用域动作在界面其它位置越权（RV-0007 R-001）。
 *
 * @param probe 探测事实
 * @returns 焦点区域
 */
export function focusAreaFromProbe(probe: FocusProbe): FocusArea {
  if (probe.dialogOpen) {
    return 'dialog';
  }
  if (probe.inPane) {
    return 'pane';
  }
  if (probe.inPanel) {
    return 'panel';
  }
  if (probe.inToolbar) {
    return 'toolbar';
  }
  return 'none';
}

/** 取当前焦点区域：对话框优先，其次按 DOM 焦点标记归类。 */
function focusAreaOf(doc: Document): FocusArea {
  const active = doc.activeElement;
  return focusAreaFromProbe({
    dialogOpen: doc.querySelector(DIALOG_SELECTOR) !== null,
    inPane: active !== null && active.closest(PANE_SELECTOR) !== null,
    inPanel: active !== null && active.closest(PANEL_SELECTOR) !== null,
    inToolbar: active !== null && active.closest(TOOLBAR_SELECTOR) !== null,
  });
}

/** 全局按键路由的安装参数。 */
export interface KeyRouterOptions {
  readonly win: Window;
  readonly doc: Document;
  readonly deps: KeyBindingDeps;
  readonly userBindings: ReadonlyMap<string, readonly string[]>;
  /** 已有用户条目的动作；出厂绑定对这些动作不再生效 */
  readonly overridden?: ReadonlySet<string>;
  /** 返回真时整条路由暂停，用于快捷键录制等场景 */
  readonly isSuspended?: () => boolean;
}

/**
 * 在外壳上安装全局按键路由。
 *
 * 捕获阶段先于 xterm 与浏览器处理：解析为动作或复制时阻止事件继续传递并执行，
 * 其余情况一律放行，裸 `Ctrl` 组合因此能原样进终端。
 *
 * @param options 窗口、文档、注册表依赖与用户绑定
 * @returns 卸载函数；外壳卸载时必须调用
 */
export function installKeyBindings(options: KeyRouterOptions): () => void {
  let composing = false;

  const handleCompositionStart = (): void => {
    composing = true;
  };
  const handleCompositionEnd = (): void => {
    composing = false;
  };
  // 窗口失焦时输入法可能不再补发 compositionend，必须清掉组合态，否则快捷键永久失效
  const handleBlur = (): void => {
    composing = false;
  };
  const handleKeyDown = (event: KeyboardEvent): void => {
    if (composing || options.isSuspended?.() === true) {
      return;
    }
    // 只有复制组合才需要读选区：普通键入不碰终端选区，避免每键一次遍历
    const copyChord = isCopyChord(event);
    const context: KeyContext = {
      focus: focusAreaOf(options.doc),
      imeActive: composing,
      hasSelection: copyChord ? hasSelectionInFocus() : false,
      platform: currentPlatform(),
      userBindings: options.userBindings,
      deps: options.deps,
      ...(options.overridden === undefined ? {} : { overridden: options.overridden }),
    };
    const resolution = resolveKey(event, context);
    if (!isHandled(resolution)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (resolution.kind === 'copy') {
      invokeAction(COPY_ACTION_ID);
      return;
    }
    if (resolution.kind === 'action') {
      invokeAction(resolution.actionId);
    }
  };

  options.win.addEventListener('keydown', handleKeyDown, true);
  options.win.addEventListener('compositionstart', handleCompositionStart, true);
  options.win.addEventListener('compositionend', handleCompositionEnd, true);
  options.win.addEventListener('blur', handleBlur, true);

  return () => {
    options.win.removeEventListener('keydown', handleKeyDown, true);
    options.win.removeEventListener('compositionstart', handleCompositionStart, true);
    options.win.removeEventListener('compositionend', handleCompositionEnd, true);
    options.win.removeEventListener('blur', handleBlur, true);
  };
}
