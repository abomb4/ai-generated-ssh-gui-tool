// Ref: TASK-0016 / FR-043、DD-0001 4.3.3「其它交互」
import { describe, expect, it } from 'vitest';

import { EMPTY_FIND_COUNT, buildSearchOptions, formatFindCount, isFindChord } from './search';
import type { FindColors } from './search';

function chord(overrides: Partial<Parameters<typeof isFindChord>[0]> = {}) {
  return {
    type: 'keydown',
    key: 'f',
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: true,
    ...overrides,
  };
}

const COLORS: FindColors = {
  match: '#4a3a12',
  matchRuler: '#e0b341',
  active: '#4c9aff',
  activeRuler: '#4c9aff',
};

describe('isFindChord', () => {
  it('Ctrl+Shift+F 与 Cmd+Shift+F 都打开查找条', () => {
    expect(isFindChord(chord())).toBe(true);
    expect(isFindChord(chord({ ctrlKey: false, metaKey: true }))).toBe(true);
  });

  it('字母大小写不影响判定', () => {
    expect(isFindChord(chord({ key: 'F' }))).toBe(true);
  });

  it('裸 Ctrl+F 不拦截，留给 shell', () => {
    expect(isFindChord(chord({ shiftKey: false }))).toBe(false);
  });

  it('带 Alt 的不算', () => {
    expect(isFindChord(chord({ altKey: true }))).toBe(false);
  });

  it('缺少 Ctrl 与 Cmd 的不算', () => {
    expect(isFindChord(chord({ ctrlKey: false }))).toBe(false);
  });

  it('非 F 键不算', () => {
    expect(isFindChord(chord({ key: 'v' }))).toBe(false);
  });

  it('keyup 不算', () => {
    expect(isFindChord(chord({ type: 'keyup' }))).toBe(false);
  });
});

describe('buildSearchOptions', () => {
  it('区分大小写开关原样传递', () => {
    expect(buildSearchOptions(true, COLORS).caseSensitive).toBe(true);
    expect(buildSearchOptions(false, COLORS).caseSensitive).toBe(false);
  });

  it('输入过程使用增量查找', () => {
    expect(buildSearchOptions(false, COLORS).incremental).toBe(true);
  });

  it('高亮配色逐项取传入的令牌值', () => {
    const options = buildSearchOptions(false, COLORS);
    expect(options.decorations?.matchBackground).toBe(COLORS.match);
    expect(options.decorations?.matchOverviewRuler).toBe(COLORS.matchRuler);
    expect(options.decorations?.activeMatchBackground).toBe(COLORS.active);
    expect(options.decorations?.activeMatchColorOverviewRuler).toBe(COLORS.activeRuler);
  });
});

describe('formatFindCount', () => {
  it('无命中显示 0/0', () => {
    expect(formatFindCount(0, 0)).toBe(EMPTY_FIND_COUNT);
    expect(formatFindCount(-1, 0)).toBe(EMPTY_FIND_COUNT);
  });

  it('序号从 1 起显示', () => {
    expect(formatFindCount(0, 5)).toBe('1/5');
    expect(formatFindCount(4, 5)).toBe('5/5');
  });

  it('超过高亮上限时序号显示为短横线', () => {
    expect(formatFindCount(-1, 1000)).toBe('-/1000');
  });
});
