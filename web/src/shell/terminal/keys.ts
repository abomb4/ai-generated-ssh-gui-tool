// 按键归属：Ctrl+C 有选区时复制，无选区时下发中断。
// Ref: TASK-0006 / FR-033、DD-0001 4.3.3「输入」

/** 判断一次按键事件是否属于「复制/中断」组合。 */
export interface KeyChord {
  readonly type: string;
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/**
 * 是否为 Ctrl+C（macOS 上是 Cmd+C）组合。
 *
 * 只有按下、且没有 Alt、且带 Ctrl 或 Cmd 时成立；其余按键交回终端。
 */
export function isCopyChord(event: KeyChord): boolean {
  if (event.type !== 'keydown') {
    return false;
  }
  if (event.altKey) {
    return false;
  }
  if (event.key.toLowerCase() !== 'c') {
    return false;
  }
  return event.ctrlKey || event.metaKey;
}

/**
 * 该组合应按「复制」处理还是交回终端。
 *
 * 有选区才复制；没有选区时交回终端，由它把 `0x03` 发给远端。
 */
export function shouldCopySelection(event: KeyChord, selection: string): boolean {
  return isCopyChord(event) && selection !== '';
}

/** 鼠标事件里中键的 `button` 取值。 */
export function isMiddleClick(event: { type: string; button: number }): boolean {
  return event.type === 'mousedown' && event.button === 1;
}
