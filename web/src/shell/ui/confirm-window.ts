// 确认子窗口服务：把 `dialog_open` 与 `dialog:answer` 封装成 Promise，调用方只关心结果。
// Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」、API-118、API-119
//
// 打开期间父窗口置入阻塞态（透明遮罩拦截指针）；应答、子窗口被关闭或打开失败都会解除。

import { ANSWER_CONFIRMED, dialogOpen, onDialogAnswer } from '../../ipc/gateway';
import type { ConfirmInput } from '../../ipc/gateway';
import { useConfirmBlockStore } from '../../stores/confirm';

export type { ConfirmInput };

/** 打开确认子窗口并等待应答：返回真表示用户确认，返回假表示取消或子窗口被关闭。 */
export async function openConfirm(input: ConfirmInput): Promise<boolean> {
  const store = useConfirmBlockStore.getState();
  store.acquire();
  try {
    return await awaitAnswer(input);
  } finally {
    useConfirmBlockStore.getState().release();
  }
}

/** 订阅应答事件后再发起开窗，避免先开窗后订阅漏掉早到的应答。 */
function awaitAnswer(input: ConfirmInput): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let unlisten: (() => void) | null = null;
    let requestId = '';

    const finish = (confirmed: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      unlisten?.();
      resolve(confirmed);
    };
    const fail = (cause: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      unlisten?.();
      reject(cause);
    };

    onDialogAnswer((answer) => {
      if (answer.request_id === requestId) {
        finish(answer.result === ANSWER_CONFIRMED);
      }
    })
      .then((dispose) => {
        unlisten = dispose;
        return dialogOpen(input);
      })
      .then((id) => {
        requestId = id;
      })
      .catch((cause: unknown) => {
        fail(cause);
      });
  });
}

/** 打开确认子窗口，确认后执行动作；取消直接返回，动作失败交给 `onError`。 */
export async function confirmThen(
  input: ConfirmInput,
  action: () => Promise<void>,
  onError: (cause: unknown) => void,
): Promise<void> {
  const confirmed = await openConfirm(input);
  if (!confirmed) {
    return;
  }
  try {
    await action();
  } catch (cause: unknown) {
    onError(cause);
  }
}
