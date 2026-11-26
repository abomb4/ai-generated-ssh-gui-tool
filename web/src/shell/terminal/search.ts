// 终端查找：快捷键识别、搜索选项与计数文案。
// Ref: TASK-0016 / FR-043、DD-0001 4.3.3「其它交互」
//
// 命中高亮由 xterm 的 SearchAddon 完成；本文件只放与会话无关的纯逻辑，
// 便于在不加载终端的单元测试里验证。

import type { ISearchOptions } from '@xterm/addon-search';

/** 查找高亮配色，取值来自 `tokens.css` 的终端配色令牌。 */
export interface FindColors {
  readonly match: string;
  readonly matchRuler: string;
  readonly active: string;
  readonly activeRuler: string;
}

/** 参与查找快捷键判定的按键字段。 */
export interface FindChord {
  readonly type: string;
  /** 物理键位（`KeyboardEvent.code`），非拉丁布局下也稳定 */
  readonly code: string;
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** 只读 CSS 变量所需的查询能力，便于用测试替身替代 `getComputedStyle`。 */
export interface StyleVars {
  getPropertyValue(name: string): string;
}

/** 无命中时的计数文案。 */
export const EMPTY_FIND_COUNT = '0/0';

/** xterm 在高亮数超过上限时返回的序号。 */
const OVERFLOWED_INDEX = -1;

/** 常规命中高亮的背景令牌。 */
const TOKEN_MATCH = '--t-find';

/** 常规命中在概览条上的标记色令牌。 */
const TOKEN_MATCH_RULER = '--warn';

/** 当前命中高亮的背景令牌。 */
const TOKEN_ACTIVE = '--t-find-active';

/** 当前命中在概览条上的标记色令牌。 */
const TOKEN_ACTIVE_RULER = '--ac';

/** 主键的物理键位（`KeyboardEvent.code`）。 */
const FIND_KEY_CODE = 'KeyF';

/** 无物理键位时回退识别的字符键位，忽略大小写。 */
const FIND_KEY = 'f';

/**
 * 判断一次按键事件是否为打开查找条的组合。
 *
 * 只认 `Ctrl+Shift+F` 与 `Cmd+Shift+F`；裸 `Ctrl+F` 属 shell 语义，不下发也不拦截。
 * 主键按物理键位判定（DD-0001 4.3.4「组合键的规范形式」），非拉丁布局同样成立。
 */
export function isFindChord(event: FindChord): boolean {
  if (event.type !== 'keydown') {
    return false;
  }
  if (!event.shiftKey) {
    return false;
  }
  if (event.altKey) {
    return false;
  }
  if (!event.ctrlKey && !event.metaKey) {
    return false;
  }
  // 合成事件可能没有 code，此时才退回字符键位
  if (event.code !== '') {
    return event.code === FIND_KEY_CODE;
  }
  return event.key.toLowerCase() === FIND_KEY;
}

/**
 * 从 CSS 变量读出查找高亮配色。
 *
 * 视觉值只在 `tokens.css` 定义，组件不写死色值；令牌缺失时返回空串，高亮退化为无背景。
 */
export function readFindColors(style: StyleVars): FindColors {
  return {
    match: style.getPropertyValue(TOKEN_MATCH).trim(),
    matchRuler: style.getPropertyValue(TOKEN_MATCH_RULER).trim(),
    active: style.getPropertyValue(TOKEN_ACTIVE).trim(),
    activeRuler: style.getPropertyValue(TOKEN_ACTIVE_RULER).trim(),
  };
}

/**
 * 构造传给 `SearchAddon` 的查找选项。
 *
 * `incremental` 让输入过程中持续扩展当前命中；`decorations` 让全部命中带背景高亮。
 */
export function buildSearchOptions(caseSensitive: boolean, colors: FindColors): ISearchOptions {
  return {
    caseSensitive,
    incremental: true,
    decorations: {
      matchBackground: colors.match,
      matchOverviewRuler: colors.matchRuler,
      activeMatchBackground: colors.active,
      activeMatchColorOverviewRuler: colors.activeRuler,
    },
  };
}

/**
 * 命中计数文案。
 *
 * 无命中显示 `0/0`；超过高亮上限时序号未知，显示 `-/<总数>`。
 */
export function formatFindCount(index: number, count: number): string {
  if (count <= 0) {
    return EMPTY_FIND_COUNT;
  }
  if (index === OVERFLOWED_INDEX) {
    return `-/${count}`;
  }
  return `${index + 1}/${count}`;
}
