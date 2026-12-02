// 通知切片：错误与结果提示，右下角堆叠，自动消失；同时留一份可回看的通知历史。
// Ref: TASK-0005 / DD-0001 4.3.1 组件树 Toasts
// Ref: TASK-0024 / FR-035、DD-0001 4.3.5（通知视图按时间倒序、可清空）

import { create } from 'zustand';

import { createIdGenerator } from '../util/id';

const TOAST_TTL_MS = 6000;

/** 通知历史保留条数；超出后丢弃最早的一条。 */
const NOTICE_LIMIT = 200;

/** 一条通知。 */
export interface Toast {
  readonly id: string;
  readonly text: string;
}

/** 通知视图里的一条历史记录。 */
export interface Notice {
  readonly id: string;
  readonly text: string;
  /** 到达时间，UTC 毫秒 */
  readonly time: number;
}

interface ToastState {
  readonly toasts: Toast[];
  /** 通知视图的历史；最新在前 */
  readonly notices: Notice[];
  readonly push: (text: string) => void;
  readonly dismiss: (id: string) => void;
  /** 清空通知视图的历史，不影响正在显示的浮层 */
  readonly clearNotices: () => void;
}

const nextToastId = createIdGenerator('toast');

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  notices: [],
  push: (text: string) => {
    const id = nextToastId.next();
    const notice: Notice = { id, text, time: Date.now() };
    set((state) => ({
      toasts: [...state.toasts, { id, text }],
      notices: [notice, ...state.notices].slice(0, NOTICE_LIMIT),
    }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    }, TOAST_TTL_MS);
  },
  dismiss: (id: string) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },
  clearNotices: () => {
    set({ notices: [] });
  },
}));
