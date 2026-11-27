// Ref: TASK-0020 / FR-043、API-113（查找条按标签各存一份）；TASK-0021 / FR-028（命令面板运行态）
import { beforeEach, describe, expect, it } from 'vitest';

import { EMPTY_FIND_BAR, useUiStore } from './ui';

/** 取指定标签的查找条状态；未打开过时返回空态。 */
function findBarOf(tabKey: string) {
  return useUiStore.getState().findBars[tabKey] ?? EMPTY_FIND_BAR;
}

beforeEach(() => {
  useUiStore.setState({ findBars: {}, paletteOpen: false, paletteRecent: [] });
});

describe('useUiStore 查找条', () => {
  it('shouldKeepFindBarsIndependentPerTab', () => {
    const store = useUiStore.getState();
    store.openFind('tab-a');
    store.setFindQuery('tab-a', 'error');
    expect(findBarOf('tab-a')).toEqual({ open: true, query: 'error', caseSensitive: false });
    expect(findBarOf('tab-b')).toEqual(EMPTY_FIND_BAR);
  });

  it('shouldClearQueryWhenClosed', () => {
    const store = useUiStore.getState();
    store.openFind('tab-a');
    store.setFindQuery('tab-a', 'error');
    store.closeFind('tab-a');
    expect(findBarOf('tab-a')).toEqual({ open: false, query: '', caseSensitive: false });
  });

  it('shouldToggleCaseOnlyForTargetTab', () => {
    const store = useUiStore.getState();
    store.toggleFindCase('tab-a');
    expect(findBarOf('tab-a').caseSensitive).toBe(true);
    expect(findBarOf('tab-b').caseSensitive).toBe(false);
  });

  it('shouldKeepCaseFlagWhenFindBarClosed', () => {
    const store = useUiStore.getState();
    store.openFind('tab-a');
    store.toggleFindCase('tab-a');
    store.closeFind('tab-a');
    expect(findBarOf('tab-a')).toEqual({ open: false, query: '', caseSensitive: true });
  });

  it('shouldDropStateWhenTabForgotten', () => {
    const store = useUiStore.getState();
    store.openFind('tab-a');
    store.forgetFind('tab-a');
    expect(useUiStore.getState().findBars['tab-a']).toBeUndefined();
    expect(findBarOf('tab-a')).toEqual(EMPTY_FIND_BAR);
  });
});

describe('useUiStore 命令面板', () => {
  it('shouldToggleOpenState', () => {
    useUiStore.getState().openPalette();
    expect(useUiStore.getState().paletteOpen).toBe(true);
    useUiStore.getState().closePalette();
    expect(useUiStore.getState().paletteOpen).toBe(false);
  });

  it('shouldMoveReusedEntryToFrontWithoutDuplicates', () => {
    const store = useUiStore.getState();
    store.notePaletteUse('action:a');
    store.notePaletteUse('conn:b');
    store.notePaletteUse('action:a');
    expect(useUiStore.getState().paletteRecent).toEqual(['action:a', 'conn:b']);
  });

  it('shouldKeepAtMostTwentyEntries', () => {
    const store = useUiStore.getState();
    for (let index = 0; index < 25; index += 1) {
      store.notePaletteUse(`action:${index}`);
    }
    const recent = useUiStore.getState().paletteRecent;
    expect(recent).toHaveLength(20);
    expect(recent[0]).toBe('action:24');
  });
});
