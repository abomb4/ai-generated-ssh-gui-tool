// 分组名对话框：新建与重命名共用。
// Ref: TASK-0005 / DD-0001 5.1 API-050、API-051

import { useState } from 'react';
import type { JSX } from 'react';

import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import { Dialog } from '../ui/Dialog';

interface GroupNameDialogProps {
  readonly title: string;
  readonly initial: string;
  readonly onCancel: () => void;
  readonly onSubmit: (name: string) => Promise<void>;
}

export function GroupNameDialog({
  title,
  initial,
  onCancel,
  onSubmit,
}: GroupNameDialogProps): JSX.Element {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();

  const submit = async (): Promise<void> => {
    if (busy || trimmed === '') {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(trimmed);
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
            className="btn btn-primary"
            disabled={busy || trimmed === ''}
            onClick={() => {
              void submit();
            }}
          >
            {t('common.confirm')}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">{t('dialog.group.name')}</span>
        <input
          value={name}
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              void submit();
            }
          }}
        />
      </label>
      {error !== null ? <p className="form-error">{error}</p> : null}
    </Dialog>
  );
}
