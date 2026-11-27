// 命令面板的匹配与排序：子序列模糊匹配与「前缀 → 词边界 → 子序列 → 最近使用」四级排序。
// Ref: TASK-0021 / FR-028、DD-0001 4.3.4「命令面板」、TP-035
// Ref: TASK-0020 / FR-033（条目快捷键提示取生效表）
//
// 只做纯计算：条目由调用方给出，最近使用由调用方注入，本文件不读任何状态切片，
// 因此排序规则可以脱离界面单独验证。

/** 命中层级；数字越小越靠前。 */
export type MatchTier = 'prefix' | 'word' | 'subsequence';

/** 参与匹配的最小条目形状。 */
export interface PaletteSearchItem {
  /** 条目 ID，用于查询最近使用位次 */
  readonly id: string;
  /** 显示文本，搜不到时用户看到的也是它 */
  readonly label: string;
  /** 额外可匹配文本，如主机、用户名与动作标识 */
  readonly keywords: readonly string[];
}

/** 层级权重；`recent` 表示空查询下只按最近使用排序。 */
const TIER_WEIGHT: Readonly<Record<MatchTier, number>> = {
  prefix: 0,
  word: 1,
  subsequence: 2,
};

/** 空查询时的统一权重，保证所有条目落在同一层。 */
const RECENT_ONLY_WEIGHT = 3;

/** 未出现在最近使用列表中的位次。 */
const NO_RECENT = Number.MAX_SAFE_INTEGER;

/** 视为词边界的字符；命中位置前一个是这些字符即算词首。 */
const WORD_SEPARATORS: ReadonlySet<string> = new Set([
  ' ',
  '-',
  '_',
  '.',
  '/',
  ':',
  '\\',
  ',',
  '(',
  ')',
  '[',
  ']',
  '·',
]);

/** 条目在排序中的中间结果。 */
interface ScoredItem<T extends PaletteSearchItem> {
  readonly item: T;
  readonly weight: number;
  readonly recent: number;
  readonly order: number;
}

/** 子序列判定：查询的字符按顺序出现即可，不要求连续。 */
function isSubsequence(haystack: string, needle: string): boolean {
  let cursor = 0;
  for (const char of haystack) {
    if (cursor < needle.length && char === needle[cursor]) {
      cursor += 1;
    }
    if (cursor === needle.length) {
      return true;
    }
  }
  return needle.length === 0;
}

/** 词边界命中：查询出现在某个词首，而不是词中间。 */
function isWordStart(haystack: string, needle: string): boolean {
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) {
      return false;
    }
    const previous = index === 0 ? '' : (haystack[index - 1] ?? '');
    if (index > 0 && WORD_SEPARATORS.has(previous)) {
      return true;
    }
    from = index + 1;
  }
  return false;
}

/**
 * 单段文本的命中层级。
 *
 * @param text 被匹配文本，调用方负责给显示原文
 * @param needle 已小写的查询串，非空
 * @returns 命中层级；不命中返回 `null`
 */
function matchTier(text: string, needle: string): MatchTier | null {
  const haystack = text.toLowerCase();
  if (haystack.startsWith(needle)) {
    return 'prefix';
  }
  if (isWordStart(haystack, needle)) {
    return 'word';
  }
  if (isSubsequence(haystack, needle)) {
    return 'subsequence';
  }
  return null;
}

/** 一条条目在全部候选文本上的最佳层级。 */
function bestTier(item: PaletteSearchItem, needle: string): MatchTier | null {
  let best: MatchTier | null = null;
  const candidates: readonly string[] = [item.label, ...item.keywords];
  for (const text of candidates) {
    const tier = matchTier(text, needle);
    if (tier === null) {
      continue;
    }
    if (best === null || TIER_WEIGHT[tier] < TIER_WEIGHT[best]) {
      best = tier;
    }
  }
  return best;
}

/** 排序比较：层级 → 最近使用 → 原始顺序。 */
function compareScored<T extends PaletteSearchItem>(left: ScoredItem<T>, right: ScoredItem<T>): number {
  if (left.weight !== right.weight) {
    return left.weight - right.weight;
  }
  if (left.recent !== right.recent) {
    return left.recent - right.recent;
  }
  return left.order - right.order;
}

/**
 * 过滤并排序命令面板条目。
 *
 * @param items 全量条目
 * @param query 用户输入；空白串按「最近使用」排序
 * @param recentIds 最近使用的条目 ID，越靠前越新
 * @returns 排序后的条目；不命中的条目不在结果中
 */
export function rankItems<T extends PaletteSearchItem>(
  items: readonly T[],
  query: string,
  recentIds: readonly string[],
): readonly T[] {
  const needle = query.trim().toLowerCase();
  const recentIndex = new Map<string, number>();
  recentIds.forEach((id, index) => {
    recentIndex.set(id, index);
  });

  const scored: ScoredItem<T>[] = [];
  items.forEach((item, order) => {
    const tier = needle === '' ? null : bestTier(item, needle);
    if (needle !== '' && tier === null) {
      return;
    }
    scored.push({
      item,
      weight: tier === null ? RECENT_ONLY_WEIGHT : TIER_WEIGHT[tier],
      recent: recentIndex.get(item.id) ?? NO_RECENT,
      order,
    });
  });

  scored.sort(compareScored);
  return scored.map((entry) => entry.item);
}

/**
 * 从给定位置起找下一个可用条目。
 *
 * @param items 已排序条目，形态只需 `disabled`
 * @param start 起始下标
 * @param step 移动方向，`1` 向下、`-1` 向上
 * @returns 可用条目下标；全部不可用时返回 `-1`
 */
export function findEnabledIndex(
  items: readonly { readonly disabled: boolean }[],
  start: number,
  step: 1 | -1,
): number {
  const total = items.length;
  if (total === 0) {
    return -1;
  }
  let index = start;
  for (let attempt = 0; attempt < total; attempt += 1) {
    index = (index + step + total) % total;
    const entry = items[index];
    if (entry !== undefined && !entry.disabled) {
      return index;
    }
  }
  return -1;
}
