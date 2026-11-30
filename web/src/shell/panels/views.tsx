// 面板视图注册：视图标题、图标与内容。内容按切片分单元接入。
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「六类视图与标识」
//
// 连接清单沿用 S2 的组件；其余五个视图的内容由 PU-019 接入，本单元先给空态。

import { t } from '../../locales';
import type { JSX } from 'react';
import type { ViewId } from '../../stores/panels';
import { ConnectionsPanel } from '../connections/ConnectionsPanel';

/** 视图标题文案键；页签与面板头部菜单共用。 */
const VIEW_TITLE_KEYS: Readonly<Record<ViewId, string>> = {
  connections: 'action.view.show-connections',
  sessions: 'action.view.show-sessions',
  files: 'action.view.show-files',
  sendlog: 'action.view.show-sendlog',
  transfers: 'action.view.show-transfers',
  notices: 'action.view.show-notices',
};

/** 面板头部的图标语义，见 `DD-0001` 4.3.5 的视图表。 */
const VIEW_ICONS: Readonly<Record<ViewId, string>> = {
  connections: '▤',
  sessions: '◈',
  files: '▦',
  sendlog: '↗',
  transfers: '⇅',
  notices: '✉',
};

/**
 * 取视图标题。
 *
 * @param view 视图标识
 * @returns 已本地化的标题
 */
export function viewTitle(view: ViewId): string {
  return t(VIEW_TITLE_KEYS[view]);
}

/**
 * 取视图图标。
 *
 * @param view 视图标识
 * @returns 单字符图标
 */
export function viewIcon(view: ViewId): string {
  return VIEW_ICONS[view];
}

/**
 * 渲染视图内容。
 *
 * @param props 目标视图
 * @returns 视图内容节点
 */
export function PanelViewBody({ view }: { readonly view: ViewId }): JSX.Element {
  if (view === 'connections') {
    return <ConnectionsPanel />;
  }
  return <p className="panel-placeholder">{t('panel.placeholder')}</p>;
}
