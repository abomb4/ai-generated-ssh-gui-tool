// Ref: TASK-0021 / FR-028、RV-0008 R-001（输入法组合期间不执行、不移动选中）
import { describe, expect, it } from 'vitest';

import { paletteKeyIntent } from './keys';

describe('paletteKeyIntent：输入法守卫', () => {
  it('shouldIgnoreEnterWhileComposing', () => {
    expect(paletteKeyIntent({ key: 'Enter', isComposing: true })).toBe('ignore');
  });

  it('shouldIgnoreArrowKeysWhileComposing', () => {
    expect(paletteKeyIntent({ key: 'ArrowDown', isComposing: true })).toBe('ignore');
    expect(paletteKeyIntent({ key: 'ArrowUp', isComposing: true })).toBe('ignore');
  });

  it('shouldIgnoreEscapeWhileComposing', () => {
    expect(paletteKeyIntent({ key: 'Escape', isComposing: true })).toBe('ignore');
  });

  it('shouldIgnoreImeProcessKeyCode', () => {
    expect(paletteKeyIntent({ key: 'Enter', keyCode: 229 })).toBe('ignore');
  });
});

describe('paletteKeyIntent：普通按键', () => {
  it('shouldRunOnEnter', () => {
    expect(paletteKeyIntent({ key: 'Enter' })).toBe('run');
  });

  it('shouldMoveSelectionOnArrows', () => {
    expect(paletteKeyIntent({ key: 'ArrowDown' })).toBe('next');
    expect(paletteKeyIntent({ key: 'ArrowUp' })).toBe('prev');
  });

  it('shouldCloseOnEscape', () => {
    expect(paletteKeyIntent({ key: 'Escape' })).toBe('close');
  });

  it('shouldIgnoreOtherKeys', () => {
    expect(paletteKeyIntent({ key: 'a' })).toBe('ignore');
    expect(paletteKeyIntent({ key: 'Tab' })).toBe('ignore');
  });
});
