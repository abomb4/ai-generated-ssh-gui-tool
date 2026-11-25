// 确认子窗口pending状态：父窗口在确认子窗口存活期间用透明遮罩拦截指针交互。
// Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」

import { create } from 'zustand';

/** 遮罩状态的唯一字段：存活的确认子窗口请求数。 */
interface ConfirmBlockState {
  readonly blocked: number;
  readonly acquire: () => void;
  readonly release: () => void;
}

/** 父窗口是否处于确认阻塞状态，供遮罩渲染做单点判定。 */
export function isConfirmBlocked(state: ConfirmBlockState): boolean {
  return state.blocked > 0;
}

/** 确认阻塞计数：`openConfirm` 开始时加一，结束（应答或失败）时减一。 */
export const useConfirmBlockStore = create<ConfirmBlockState>((set) => ({
  blocked: 0,
  acquire: () => {
    set((state) => ({ blocked: state.blocked + 1 }));
  },
  release: () => {
    set((state) => ({ blocked: Math.max(state.blocked - 1, 0) }));
  },
}));
