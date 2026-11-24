// 通知切片：错误与结果提示，右下角堆叠，自动消失。
// Ref: TASK-0005 / DD-0001 4.3.1 组件树 Toasts

import { create } from 'zustand';

const TOAST_TTL_MS = 6000;

/** 一条通知。 */
export interface Toast {
  readonly id: string;
  readonly text: string;
}

interface ToastState {
  readonly toasts: Toast[];
  readonly push: (text: string) => void;
  readonly dismiss: (id: string) => void;
}

let sequence = 0;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (text: string) => {
    sequence += 1;
    const id = `toast-${sequence}`;
    set((state) => ({ toasts: [...state.toasts, { id, text }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    }, TOAST_TTL_MS);
  },
  dismiss: (id: string) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },
}));
