// 内存快照切片：最近一帧、最近一次成功值与连续失败计数。
// Ref: TASK-0014 / FR-059、FR-060、DD-0001 4.3.1「状态切片」、API-116、API-117
//
// 后端每 5 秒推送 `app:mem`；全部窗口最小化时暂停，恢复可见时立即补一帧。
// 连续失败计数由本切片维护，置灰阈值在 status.ts 单点定义（MEMORY_FAIL_LIMIT）。

import { create } from 'zustand';

import { onAppMem } from '../ipc/gateway';
import type { MemorySnapshot } from '../types/generated/MemorySnapshot';

interface MemState {
  /** 最近一帧，含失败与不支持状态 */
  readonly latest: MemorySnapshot | null;
  /** 最近一次 `ok` 的快照；失败时用于保留显示值 */
  readonly lastOk: MemorySnapshot | null;
  /** 连续 `failed` 帧数；`ok` 或 `unsupported` 清零 */
  readonly failStreak: number;
  readonly apply: (snapshot: MemorySnapshot) => void;
}

export const useMemStore = create<MemState>((set) => ({
  latest: null,
  lastOk: null,
  failStreak: 0,
  apply: (snapshot) =>
    set((state) => {
      if (snapshot.status === 'failed') {
        return { latest: snapshot, failStreak: state.failStreak + 1 };
      }
      if (snapshot.status === 'unsupported') {
        return { latest: snapshot, lastOk: null, failStreak: 0 };
      }
      return { latest: snapshot, lastOk: snapshot, failStreak: 0 };
    }),
}));

/** 订阅 `app:mem`，返回取消订阅函数。 */
export async function initMemEvents(): Promise<() => void> {
  return onAppMem((snapshot) => {
    useMemStore.getState().apply(snapshot);
  });
}
