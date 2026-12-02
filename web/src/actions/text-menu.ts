// 文本输入右键菜单：复制、剪切、粘贴、全选。
// Ref: TASK-0028 / FR-026（发送框右键编辑）
//
// WebView2 的应用内默认右键菜单不可用，这里用应用自己的菜单补上文本编辑。
// 与面板页签同理，操作需要「目标控件」参数，不进动作注册表；条目仍只携带动作标识，
// 由 `invoke.ts` 统一分发，目标控件经菜单上下文传入。

import { t } from '../locales';
import type { ActionMenuEntry } from '../shell/menu/menu';

/** 复制选中文本。 */
export const TEXT_COPY_ACTION = 'text.copy';

/** 剪切选中文本。 */
export const TEXT_CUT_ACTION = 'text.cut';

/** 在光标处粘贴。 */
export const TEXT_PASTE_ACTION = 'text.paste';

/** 全选控件内容。 */
export const TEXT_SELECT_ALL_ACTION = 'text.select-all';

/**
 * 生成文本输入的右键条目。
 *
 * @param hasSelection 打开菜单时是否有选区；复制与剪切随之置灰
 * @returns 复制、剪切、粘贴、全选四条
 */
export function textMenuEntries(hasSelection: boolean): readonly ActionMenuEntry[] {
  return [
    { actionId: TEXT_COPY_ACTION, label: t('text.copy'), disabled: !hasSelection },
    { actionId: TEXT_CUT_ACTION, label: t('text.cut'), disabled: !hasSelection },
    { actionId: TEXT_PASTE_ACTION, label: t('text.paste') },
    { actionId: TEXT_SELECT_ALL_ACTION, label: t('text.selectAll') },
  ];
}
