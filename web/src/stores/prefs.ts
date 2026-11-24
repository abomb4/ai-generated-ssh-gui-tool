// 偏好切片：后端快照的只读副本，全界面读它。
// Ref: TASK-0004 / DD-0001 4.3.1「状态切片」、5.4 API-112

import { create } from 'zustand';

import { prefSnapshot } from '../ipc/gateway';
import type { PrefsSnapshot } from '../types/generated/PrefsSnapshot';

interface PrefsState {
  readonly snapshot: PrefsSnapshot | null;
  /** 首次渲染前拉一次快照；S9 起改由 `prefs:changed` 增量更新 */
  readonly load: () => Promise<PrefsSnapshot>;
  /** 用新快照替换当前值 */
  readonly replace: (snapshot: PrefsSnapshot) => void;
}

export const usePrefsStore = create<PrefsState>((set) => ({
  snapshot: null,
  load: async () => {
    const snapshot = await prefSnapshot();
    set({ snapshot });
    return snapshot;
  },
  replace: (snapshot) => {
    set({ snapshot });
  },
}));
