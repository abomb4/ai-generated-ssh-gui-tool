// Ref: TASK-0020 / FR-043、API-113（查找条按标签各存一份）
import { beforeEach, describe, expect, it } from 'vitest';

import { EMPTY_FIND_BAR, useUiStore } from './ui';

/** 取指定标签的查找条状态；未打开过时返回空态。 */
function findBarOf(tabKey: string) {
  return useUiStore.getState().findBars[tabKey] ?? EMPTY_FIND_BAR;
}

beforeEach(() => {
  useUiStore.setState({ findBars: {} });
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

  it('shouldDropStateWhenTabForgotten', () => {
    const store = useUiStore.getState();
    store.openFind('tab-a');
    store.forgetFind('tab-a');
    expect(useUiStore.getState().findBars['tab-a']).toBeUndefined();
    expect(findBarOf('tab-a')).toEqual(EMPTY_FIND_BAR);
  });
});
