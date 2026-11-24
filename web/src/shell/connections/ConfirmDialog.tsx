// 确认对话框：删除连接与分组时使用，自带失败提示。
// Ref: TASK-0005 / DD-0001 4.3.6「编辑器与对话框」

import { useState } from 'react';
import type { JSX } from 'react';

import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import { Dialog } from '../ui/Dialog';

interface ConfirmDialogProps {
  readonly title: string;
  readonly message: string;
  readonly confirmText: string;
  readonly onCancel: () => void;
  readonly onConfirm: () => Promise<void>;
}

export function ConfirmDialog({
  title,
  message,
  confirmText,
  onCancel,
  onConfirm,
}: ConfirmDialogProps): JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (cause: unknown) {
      setError(describeError(cause, t));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => {
              void submit();
            }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <p className="dialog-text">{message}</p>
      {error !== null ? <p className="form-error">{error}</p> : null}
    </Dialog>
  );
}
