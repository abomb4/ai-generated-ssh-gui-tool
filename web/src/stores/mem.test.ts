import { beforeEach, describe, expect, it } from 'vitest';

import type { MemorySnapshot } from '../types/generated/MemorySnapshot';
import { useMemStore } from './mem';

const MIB = 1024 * 1024;

function snapshot(overrides: Partial<MemorySnapshot>): MemorySnapshot {
  return {
    status: 'ok',
    platform_supported: true,
    self_bytes: 41 * MIB,
    webview_bytes: 210 * MIB,
    total_bytes: 251 * MIB,
    process_count: 3,
    sampled_at_ms: 1_764_000_000_000,
    ...overrides,
  };
}

describe('useMemStore', () => {
  beforeEach(() => {
    useMemStore.setState({ latest: null, lastOk: null, failStreak: 0 });
  });

  it('shouldStoreLatestAndLastOkWhenStatusIsOk', () => {
    useMemStore.getState().apply(snapshot({}));

    const state = useMemStore.getState();
    expect(state.latest?.status).toBe('ok');
    expect(state.lastOk?.total_bytes).toBe(251 * MIB);
    expect(state.failStreak).toBe(0);
  });

  it('shouldIncreaseStreakAndKeepLastOkWhenStatusIsFailed', () => {
    useMemStore.getState().apply(snapshot({}));
    useMemStore.getState().apply(snapshot({ status: 'failed' }));
    useMemStore.getState().apply(snapshot({ status: 'failed' }));

    const state = useMemStore.getState();
    expect(state.failStreak).toBe(2);
    expect(state.lastOk?.total_bytes).toBe(251 * MIB);
  });

  it('shouldResetStreakWhenStatusIsOkAgain', () => {
    useMemStore.getState().apply(snapshot({ status: 'failed' }));
    useMemStore.getState().apply(snapshot({}));

    expect(useMemStore.getState().failStreak).toBe(0);
  });

  it('shouldClearLastOkWhenPlatformIsUnsupported', () => {
    useMemStore.getState().apply(snapshot({}));
    useMemStore.getState().apply(
      snapshot({ status: 'unsupported', platform_supported: false, total_bytes: 0 }),
    );

    const state = useMemStore.getState();
    expect(state.lastOk).toBeNull();
    expect(state.failStreak).toBe(0);
  });
});
