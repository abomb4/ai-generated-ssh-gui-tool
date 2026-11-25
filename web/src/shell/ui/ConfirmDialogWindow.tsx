// 常驻确认对话框窗口的页面内容：宿主以 `#/dialog-confirm` 打开本页，经 `dialog:show`
// 唤起后取载荷渲染标题、正文与两枚按钮，就绪后请宿主显示窗口。
// Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」、API-119 至 API-122
//
// 窗口常驻不销毁：应答后宿主隐藏窗口并清空本地载荷；`Esc` 等同取消；
// 标题区带拖动区属性，整窗可拖动。启动时空闲预建也会加载本页，
// 宿主对「无服务载荷」的 `dialog_ready` 按空操作处理，不会误显示窗口。

import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';

import { dialogAnswer, dialogCurrent, dialogReady, onDialogShow } from '../../ipc/gateway';
import { describeError } from '../../ipc/errors';
import { t } from '../../locales';
import type { ConfirmPayload } from '../../types/generated/ConfirmPayload';

/** `KeyboardEvent.key` 的 Esc 取值。 */
const ESCAPE_KEY = 'Escape';

export function ConfirmDialogWindow(): JSX.Element {
  const [payload, setPayload] = useState<ConfirmPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const value = await dialogCurrent();
      setPayload(value);
    } catch (cause: unknown) {
      setError(describeError(cause, t));
    }
    try {
      await dialogReady();
    } catch (cause: unknown) {
      console.warn('[dialog] 就绪信号发送失败', cause);
    }
  }, []);

  const answer = useCallback(async (confirmed: boolean): Promise<void> => {
    if (busyRef.current || payload === null) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await dialogAnswer(payload.request_id, confirmed);
      setPayload(null);
      setError(null);
    } catch (cause: unknown) {
      setError(describeError(cause, t));
    }
    busyRef.current = false;
    setBusy(false);
  }, [payload]);

  useEffect(() => {
    let disposed = false;
    let unlistenShow: (() => void) | null = null;
    void onDialogShow(() => {
      void load();
    })
      .then((dispose) => {
        if (disposed) {
          dispose();
          return;
        }
        unlistenShow = dispose;
      })
      .catch((cause: unknown) => {
        console.warn('[dialog] 唤起事件订阅失败', cause);
      });
    void load();
    return () => {
      disposed = true;
      unlistenShow?.();
    };
  }, [load]);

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

  return (
    <div className="confirm-window">
      <div className="confirm-drag" data-tauri-drag-region>
        <span className="confirm-title">{payload?.title ?? ''}</span>
      </div>
      {error !== null ? (
        <div className="confirm-body">
          <p className="form-error">{error}</p>
        </div>
      ) : null}
      {payload !== null ? (
        <div className="confirm-body">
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
      ) : null}
    </div>
  );
}
