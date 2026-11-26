// 确认对话框服务：把宿主的系统原生确认对话框封装成 Promise，调用方只关心结果。
// Ref: TASK-0007 / DD-0001 4.3.1「确认对话框」、API-118
//
// 原生对话框是操作系统模态窗口，父窗口阻塞由系统保证，前端无需遮罩。

import { dialogConfirm } from '../../ipc/gateway';
import type { ConfirmInput } from '../../ipc/gateway';

export type { ConfirmInput };

/** 打开系统原生确认对话框：返回真表示用户确认，返回假表示取消或关闭。 */
export async function openConfirm(input: ConfirmInput): Promise<boolean> {
  return dialogConfirm(input);
}

/** 打开确认对话框，确认后执行动作；取消直接返回，动作失败交给 `onError`。 */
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
