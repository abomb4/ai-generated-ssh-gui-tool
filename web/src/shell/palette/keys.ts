// 命令面板按键意图：先判输入法组合，再把按键折成可执行的意图。
// Ref: TASK-0021 / FR-028、DD-0001 4.3.4「按键解析顺序」第 1 条、RV-0008 R-001
//
// 中文输入法组合期间，提交候选词的 Enter 与候选窗翻页的上下键同样是普通 keydown；
// 若不先判组合状态，面板会把它们当成「执行」与「选择」。判定抽成纯函数以便单测，
// 组件只负责把原生事件字段传进来。

/** 面板按键意图；`ignore` 表示交回输入法或浏览器，不阻止默认行为。 */
export type PaletteKeyIntent = 'ignore' | 'close' | 'prev' | 'next' | 'run';

/** 判定所需的按键字段；`keyCode` 只用于兼容输入法处理键。 */
export interface PaletteKeyLike {
  /** `KeyboardEvent.key` */
  readonly key: string;
  /** `KeyboardEvent.isComposing`；输入法组合中为真 */
  readonly isComposing?: boolean;
  /** `KeyboardEvent.keyCode`；输入法处理键为 229 */
  readonly keyCode?: number;
}

/** 部分输入法在组合期间上报的处理键码。 */
const IME_PROCESS_KEY_CODE = 229;

/**
 * 把一次按键折成面板意图。
 *
 * @param event 按键字段；`isComposing` 与 `keyCode` 取原生事件值
 * @returns 按键意图；输入法组合期间恒为 `ignore`
 */
export function paletteKeyIntent(event: PaletteKeyLike): PaletteKeyIntent {
  const imeActive = event.isComposing === true;
  const imeProcessKey = event.keyCode === IME_PROCESS_KEY_CODE;
  if (imeActive || imeProcessKey) {
    return 'ignore';
  }
  if (event.key === 'Escape') {
    return 'close';
  }
  if (event.key === 'ArrowUp') {
    return 'prev';
  }
  if (event.key === 'ArrowDown') {
    return 'next';
  }
  if (event.key === 'Enter') {
    return 'run';
  }
  return 'ignore';
}
