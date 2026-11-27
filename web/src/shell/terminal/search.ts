// 终端查找：搜索选项与计数文案。
// Ref: TASK-0016 / FR-043、DD-0001 4.3.3「其它交互」
//
// 命中高亮由 xterm 的 SearchAddon 完成；快捷键由 `actions/key.ts` 按注册表出厂绑定
// 解析（TASK-0020），本文件只放与会话无关的纯逻辑，便于单元测试。

import type { ISearchOptions } from '@xterm/addon-search';

/** 查找高亮配色，取值来自 `tokens.css` 的终端配色令牌。 */
export interface FindColors {
  readonly match: string;
  readonly matchRuler: string;
  readonly active: string;
  readonly activeRuler: string;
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
