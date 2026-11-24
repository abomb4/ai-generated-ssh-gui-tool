// Ref: TASK-0006 / DD-0001 4.3.3「输入」
import { describe, expect, it } from 'vitest';

import { isCopyChord, isMiddleClick, shouldCopySelection } from './keys';

function chord(overrides: Partial<Parameters<typeof isCopyChord>[0]> = {}) {
  return {
    type: 'keydown',
    key: 'c',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...overrides,
  };
}

describe('isCopyChord', () => {
  it('Ctrl+C 与 Cmd+C 都算复制组合', () => {
    expect(isCopyChord(chord({ ctrlKey: true }))).toBe(true);
    expect(isCopyChord(chord({ metaKey: true }))).toBe(true);
  });

  it('裸 C 不算', () => {
    expect(isCopyChord(chord())).toBe(false);
  });

  it('带 Alt 不算', () => {
    expect(isCopyChord(chord({ ctrlKey: true, altKey: true }))).toBe(false);
  });

  it('非 C 键不算', () => {
    expect(isCopyChord(chord({ key: 'v', ctrlKey: true }))).toBe(false);
  });

  it('keyup 不算', () => {
    expect(isCopyChord(chord({ type: 'keyup', ctrlKey: true }))).toBe(false);
  });
});

describe('shouldCopySelection', () => {
  it('有选区时复制并阻止下发', () => {
    expect(shouldCopySelection(chord({ ctrlKey: true }), 'hello')).toBe(true);
  });

  it('无选区时交回终端下发中断', () => {
    expect(shouldCopySelection(chord({ ctrlKey: true }), '')).toBe(false);
  });

  it('没有组合键时不复制', () => {
    expect(shouldCopySelection(chord(), 'hello')).toBe(false);
  });
});

describe('isMiddleClick', () => {
  it('只有中键按下算粘贴', () => {
    expect(isMiddleClick({ type: 'mousedown', button: 1 })).toBe(true);
    expect(isMiddleClick({ type: 'mousedown', button: 0 })).toBe(false);
    expect(isMiddleClick({ type: 'mouseup', button: 1 })).toBe(false);
  });
});
