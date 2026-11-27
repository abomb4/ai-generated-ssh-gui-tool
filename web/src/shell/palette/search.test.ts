// Ref: TASK-0021 / FR-028、TP-035「命令面板排序」
import { describe, expect, it } from 'vitest';

import { findEnabledIndex, rankItems } from './search';
import type { PaletteSearchItem } from './search';

function item(id: string, label: string, keywords: readonly string[] = []): PaletteSearchItem {
  return { id, label, keywords };
}

/** 取排序结果里的条目 ID 序列。 */
function ids(items: readonly PaletteSearchItem[]): readonly string[] {
  return items.map((entry) => entry.id);
}

describe('rankItems：四级排序', () => {
  const items: readonly PaletteSearchItem[] = [
    item('sub', 'weekly backup'),
    item('word', 'old web'),
    item('prefix', 'web server'),
  ];

  it('shouldRankPrefixBeforeWordBeforeSubsequence', () => {
    expect(ids(rankItems(items, 'web', []))).toEqual(['prefix', 'word', 'sub']);
  });

  it('shouldDropItemsWithoutAnyHit', () => {
    expect(ids(rankItems([item('a', '新建连接'), item('b', '分屏')], '分屏', []))).toEqual(['b']);
  });

  it('shouldMatchChineseSubsequence', () => {
    const result = rankItems([item('a', '水平分屏'), item('b', '垂直分屏')], '分屏', []);
    expect(ids(result)).toEqual(['a', 'b']);
  });

  it('shouldOrderSameTierByRecentUse', () => {
    const result = rankItems(items, '', ['sub', 'word']);
    expect(ids(result)).toEqual(['sub', 'word', 'prefix']);
  });

  it('shouldKeepOriginalOrderForUnusedItems', () => {
    const result = rankItems(items, '', ['word']);
    expect(ids(result)).toEqual(['word', 'sub', 'prefix']);
  });

  it('shouldPreferRecentWithinSameTier', () => {
    const same: readonly PaletteSearchItem[] = [item('a', 'web a'), item('b', 'web b')];
    expect(ids(rankItems(same, 'web', ['b']))).toEqual(['b', 'a']);
  });

  it('shouldMatchKeywordsAsWellAsLabel', () => {
    const result = rankItems([item('a', '生产库', ['db-01.example.com'])], 'db-01', []);
    expect(ids(result)).toEqual(['a']);
  });

  it('shouldIgnoreCaseAndSurroundingSpaces', () => {
    expect(ids(rankItems([item('a', 'Web Server')], '  WEB  ', []))).toEqual(['a']);
  });
});

describe('findEnabledIndex', () => {
  const rows = [
    { disabled: true },
    { disabled: false },
    { disabled: true },
    { disabled: false },
  ];

  it('shouldSkipDisabledRowsForward', () => {
    expect(findEnabledIndex(rows, 0, 1)).toBe(1);
  });

  it('shouldSkipDisabledRowsBackwardAndWrap', () => {
    expect(findEnabledIndex(rows, 1, -1)).toBe(3);
  });

  it('shouldReturnMinusOneWhenAllDisabled', () => {
    expect(findEnabledIndex([{ disabled: true }], 0, 1)).toBe(-1);
  });
});
