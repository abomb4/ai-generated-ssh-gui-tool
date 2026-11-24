// 通知浮层：右下角堆叠，点击关闭，6 秒自动消失。
// Ref: TASK-0005 / DD-0001 4.3.1 组件树 Toasts

import type { JSX } from 'react';

import { useToastStore } from '../stores/toasts';

export function Toasts(): JSX.Element | null {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="toasts" role="status">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          className="toast"
          onClick={() => {
            dismiss(toast.id);
          }}
        >
          {toast.text}
        </button>
      ))}
    </div>
  );
}
