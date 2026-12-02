// 面板页签右键菜单：移动视图与关闭视图两个参数化操作。
// Ref: TASK-0024 / FR-038、DD-0001 4.3.5「头部四项操作分两类」
//
// 这两类操作需要「目标面板 / 目标视图」参数，设计明确不进动作注册表，
// 因此不参与菜单栏与命令面板；条目仍只携带动作标识，由 `invoke.ts` 统一分发。

import { t } from '../locales';
import type { ActionMenuEntry } from '../shell/menu/menu';
import type { PanelId, ViewId } from '../stores/panels';

/** 移动视图的动作标识；后缀为目标面板。 */
export const PANEL_MOVE_VIEW_ACTIONS: Readonly<Record<PanelId, string>> = {
  left: 'panel.move-view-left',
  right: 'panel.move-view-right',
  bottom: 'panel.move-view-bottom',
};

/** 关闭当前视图的动作标识。 */
export const PANEL_CLOSE_VIEW_ACTION = 'panel.close-view';

/** 页签右键菜单的移动顺序与三个目标面板一致。 */
const MOVE_ORDER: readonly PanelId[] = ['left', 'right', 'bottom'];

/** 目标面板的文案键；与面板头部菜单共用。 */
const MOVE_LABEL_KEYS: Readonly<Record<PanelId, string>> = {
  left: 'panel.moveToLeft',
  right: 'panel.moveToRight',
  bottom: 'panel.moveToBottom',
};

/** 页签右键所需的事实。 */
export interface PanelTabFacts {
  /** 被右键的视图 */
  readonly view: ViewId;
  /** 视图当前所在面板；同面板的移动项置灰 */
  readonly panel: PanelId;
}

/**
 * 生成面板页签右键条目。
 *
 * @param facts 被右键的视图与所在面板
 * @returns 三条移动项与一条关闭项；移动目标为当前面板时置灰
 */
export function panelTabMenuEntries(facts: PanelTabFacts): readonly ActionMenuEntry[] {
  const entries: ActionMenuEntry[] = MOVE_ORDER.map((target) => ({
    actionId: PANEL_MOVE_VIEW_ACTIONS[target],
    label: t(MOVE_LABEL_KEYS[target]),
    disabled: target === facts.panel,
  }));
  entries.push({
    actionId: PANEL_CLOSE_VIEW_ACTION,
    label: t('panel.closeCurrent'),
  });
  return entries;
}
