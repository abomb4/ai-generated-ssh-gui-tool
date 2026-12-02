// 文本输入右键菜单的实现：复制、剪切、粘贴、全选。
// Ref: TASK-0028 / FR-026（发送框右键编辑）
//
// 目标控件由菜单打开时的上下文传入，不读 `document.activeElement`：
// 点选菜单项会让焦点离开输入框，读焦点会落空。
// 写回走原生 value setter 再派发 input 事件，受控组件据此同步。

import { describeError } from '../ipc/errors';
import { t } from '../locales';
import { copyText, pasteText } from '../shell/terminal/clipboard';
import { useToastStore } from '../stores/toasts';

/** 支持文本编辑的控件。 */
export type TextField = HTMLTextAreaElement | HTMLInputElement;

/** 剪贴板失败统一提示，不阻断其它操作。 */
function reportFailure(cause: unknown): void {
  useToastStore.getState().push(describeError(cause, t));
}

/**
 * 写入新值并派发 input，让受控组件同步。
 *
 * @param field 目标控件
 * @param value 新值
 */
function replaceValue(field: TextField, value: string): void {
  const prototype =
    field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (setter === undefined) {
    field.value = value;
  } else {
    setter.call(field, value);
  }
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * 复制或剪切当前选区。
 *
 * @param field 目标控件
 * @param cut 为 `true` 时复制后删除选区
 * @returns 有选区并已提交复制时为 `true`；无选区返回 `false`
 */
export function copyOrCutField(field: TextField, cut: boolean): boolean {
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;
  if (start === end) {
    return false;
  }
  const selected = field.value.slice(start, end);
  void copyText(selected)
    .then(() => {
      if (cut) {
        const next = field.value.slice(0, start) + field.value.slice(end);
        replaceValue(field, next);
        field.setSelectionRange(start, start);
      }
      // 菜单点选会让焦点离开输入框，操作完成后还回去，避免展开区误收
      field.focus();
    })
    .catch(reportFailure);
  return true;
}

/**
 * 在光标处粘贴剪贴板文本。
 *
 * @param field 目标控件
 * @returns 已发起粘贴时为 `true`
 */
export function pasteField(field: TextField): boolean {
  void pasteText()
    .then((text) => {
      if (text === '') {
        return;
      }
      const start = field.selectionStart ?? field.value.length;
      const end = field.selectionEnd ?? field.value.length;
      const next = field.value.slice(0, start) + text + field.value.slice(end);
      replaceValue(field, next);
      const caret = start + text.length;
      field.focus();
      field.setSelectionRange(caret, caret);
    })
    .catch(reportFailure);
  return true;
}

/**
 * 全选控件内容。
 *
 * @param field 目标控件
 * @returns 恒为 `true`
 */
export function selectAllField(field: TextField): boolean {
  field.focus();
  field.select();
  return true;
}
