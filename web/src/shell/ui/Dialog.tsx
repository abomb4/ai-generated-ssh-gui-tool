// 通用对话框外壳：遮罩、标题、内容、底部按钮。
// Ref: TASK-0005 / DD-0001 4.3.6「编辑器与对话框」

import type { JSX, ReactNode } from 'react';

import { t } from '../../locales';

interface DialogProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly onClose: () => void;
  /** 尺寸：`sm` 为窄对话框（默认），`md` 为固定外框的编辑类对话框 */
  readonly size?: 'sm' | 'md';
}

export function Dialog({ title, children, footer, onClose, size = 'sm' }: DialogProps): JSX.Element {
  const className = size === 'md' ? 'modal' : 'modal modal-sm';
  return (
    <div
      className="modal-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={className} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">{title}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{footer}</div>
      </div>
    </div>
  );
}
