// 终端归属：Ctrl+C 双语义、裸 Ctrl 与中键粘贴的判定。
// Ref: TASK-0006 / FR-033、DD-0001 4.3.3「输入」
// Ref: TASK-0020 / FR-033、DD-0001 4.3.4「按键解析顺序」
//
// 本文件只回答「这个组合在终端里意味着什么」，不查注册表、不执行动作；
// 五级归属由 `actions/key.ts` 调用这里做判定。

/** 参与组合判定的按键字段。 */
export interface KeyChord {
  readonly type: string;
  /** 物理键位（`KeyboardEvent.code`）；有值时优先于字符键位判定 */
  readonly code?: string;
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** 字母 C 的物理键位。 */
const COPY_KEY_CODE = 'KeyC';

/** 无物理键位时的字符兜底。 */
const COPY_KEY = 'c';

/** 主键是否为 C：按物理键位判定，非拉丁布局同样成立。 */
function isCopyKey(event: KeyChord): boolean {
  if (event.code !== undefined && event.code !== '') {
    return event.code === COPY_KEY_CODE;
  }
  return event.key.toLowerCase() === COPY_KEY;
}

/**
 * 是否为 Ctrl+C（macOS 上是 Cmd+C）组合。
 *
 * 只有按下、且没有 Alt、且带 Ctrl 或 Cmd 时成立；其余按键交回终端。
 *
 * @param event 按键事件
 * @returns 属于复制/中断组合时为 `true`
 */
export function isCopyChord(event: KeyChord): boolean {
  if (event.type !== 'keydown') {
    return false;
  }
  if (event.altKey) {
    return false;
  }
  if (!isCopyKey(event)) {
    return false;
  }
  return event.ctrlKey || event.metaKey;
}

/**
 * 该组合应按「复制」处理还是交回终端。
 *
 * 有选区才复制；没有选区时交回终端，由它把 `0x03` 发给远端。
 *
 * @param event 按键事件
 * @param selection 终端当前选区
 * @returns 应复制时为 `true`
 */
export function shouldCopySelection(event: KeyChord, selection: string): boolean {
  return isCopyChord(event) && selection !== '';
}

/**
 * 是否为不含 Shift、Alt、Meta 的裸 `Ctrl` 组合。
 *
 * 这类组合在终端聚焦且未命中用户绑定时原样下发远端（`Ctrl+W` 删词等）。
 *
 * @param event 按键事件
 * @returns 属于裸 `Ctrl` 组合时为 `true`
 */
export function isBareCtrlChord(event: KeyChord): boolean {
  if (event.type !== 'keydown') {
    return false;
  }
  if (!event.ctrlKey) {
    return false;
  }
  return !event.altKey && !event.shiftKey && !event.metaKey;
}

/** 鼠标事件里中键的 `button` 取值。 */
const MIDDLE_BUTTON = 1;

/**
 * 是否为中键按下（终端内粘贴）。
 *
 * @param event 鼠标事件
 * @returns 中键按下时为 `true`
 */
export function isMiddleClick(event: { type: string; button: number }): boolean {
  return event.type === 'mousedown' && event.button === MIDDLE_BUTTON;
}
