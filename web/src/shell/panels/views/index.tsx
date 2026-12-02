// 面板视图注册：视图标题、图标与内容。
// Ref: TASK-0024 / FR-035、DD-0001 4.3.5「六类视图与标识」、4.3.8「原型映射」
//
// 六个视图按出厂归属挂到面板；内容各自独立，面板容器只负责页签与显隐。
// 连接清单视图沿用 S2 的组件，其余五类在本目录内实现。

import { t } from '../../../locales';
import type { JSX } from 'react';
import type { ViewId } from '../../../stores/panels';
import { ConnectionsPanel } from '../../connections/ConnectionsPanel';
import { FilesView } from './Files';
import { NoticesView } from './Notices';
import { SendLogView } from './SendLog';
import { SessionsView } from './Sessions';
import { TransfersView } from './Transfers';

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
  switch (view) {
    case 'connections':
      return <ConnectionsPanel />;
    case 'sessions':
      return <SessionsView />;
    case 'files':
      return <FilesView />;
    case 'sendlog':
      return <SendLogView />;
    case 'transfers':
      return <TransfersView />;
    case 'notices':
      return <NoticesView />;
  }
}
