// 确认子窗口的页面内容：宿主以 `#/dialog-confirm` 打开本页，取载荷渲染标题、正文与两枚按钮。
// Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」、API-119
//
// 应答后宿主销毁本窗口；`Esc` 与加载失败都按取消口径处理，不留无应答的悬挂窗口。

import { useEffect, useState } from 'react';
import type { JSX } from 'react';

import { dialogAnswer, dialogCurrent } from '../../ipc/gateway';
import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import type { ConfirmPayload } from '../../types/generated/ConfirmPayload';

/** `KeyboardEvent.key` 的 Esc 取值。 */
const ESCAPE_KEY = 'Escape';

export function ConfirmDialogWindow(): JSX.Element {
  const [payload, setPayload] = useState<ConfirmPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let disposed = false;
    dialogCurrent()
      .then((value) => {
        if (!disposed) {
          setPayload(value);
        }
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          setError(describeError(cause, t));
        }
      });
    return () => {
      disposed = true;
    };
  }, []);

  const answer = async (confirmed: boolean): Promise<void> => {
    if (busy || payload === null) {
      return;
    }
    setBusy(true);
    try {
      await dialogAnswer(payload.request_id, confirmed);
    } catch (cause: unknown) {
      setError(describeError(cause, t));
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== ESCAPE_KEY) {
        return;
      }
      event.preventDefault();
      void answer(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  if (error !== null) {
    return (
      <div className="confirm-window">
        <p className="form-error">{error}</p>
      </div>
    );
  }

  if (payload === null) {
    return <div className="confirm-window" />;
  }

  return (
    <div className="confirm-window">
      <p className="confirm-title">{payload.title}</p>
      <p className="dialog-text">{payload.message}</p>
      <div className="confirm-actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            void answer(false);
          }}
        >
          {payload.cancel_text}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={busy}
          onClick={() => {
            void answer(true);
          }}
        >
          {payload.confirm_text}
        </button>
      </div>
    </div>
  );
}
