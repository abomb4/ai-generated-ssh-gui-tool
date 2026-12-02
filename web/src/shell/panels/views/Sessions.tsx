// 会话视图：全局会话列表，点击定位到对应标签。
// Ref: TASK-0024 / FR-014、FR-036、DD-0001 4.3.5「各视图的交互要点」
//
// 与标签读同一份状态：行来自 `useSessionsStore`，激活项与标签条一致；
// 连接资料（用户名、隧道数）只用来补显示，不参与状态判定。
// 首屏加载交给切片的 `ensureLoaded` 去重，本视图不单独发起请求；失败原因直接显示在空态。

import { useEffect } from 'react';
import type { JSX } from 'react';

import { t } from '../../../locales';
import { useConnectionsStore } from '../../../stores/connections';
import { useLayoutStore } from '../../../stores/layout';
import { useSessionsStore } from '../../../stores/sessions';
import { findGroupOfTab } from '../../layout/tree';
import { sessionRows } from './models';

/**
 * 渲染会话视图：与标签同源的列表，点击定位到对应标签。
 *
 * @returns 会话视图节点；无会话时显示空态
 */
export function SessionsView(): JSX.Element {
  const tabs = useSessionsStore((state) => state.tabs);
  const activeKey = useSessionsStore((state) => state.activeKey);
  const connections = useConnectionsStore((state) => state.all);
  const loadError = useConnectionsStore((state) => state.error);
  const ensureLoaded = useConnectionsStore((state) => state.ensureLoaded);
  const root = useLayoutStore((state) => state.root);
  const activateTab = useLayoutStore((state) => state.activateTab);

  // 首屏加载由切片去重：连接清单已加载过就不再发请求
  useEffect(() => {
    void ensureLoaded();
  }, [ensureLoaded]);

  const rows = sessionRows(tabs, connections, activeKey);

  const locate = (tabKey: string): void => {
    const group = findGroupOfTab(root, tabKey);
    if (group !== null) {
      activateTab(group.id, tabKey);
    }
  };

  return (
    <div className="view-sessions">
      <header className="view-head">
        <span className="view-title">{t('action.view.show-sessions')}</span>
        <span className="view-count">{rows.length}</span>
      </header>
      {rows.length === 0 ? (
        <div className="list-empty">
          <p>{t('sessions.empty')}</p>
          <p className="empty-hint">{loadError ?? t('sessions.emptyHint')}</p>
        </div>
      ) : (
        <ul className="session-list">
          {rows.map((row) => (
            <li key={row.key}>
              <button
                type="button"
                className={row.active ? 'session-row active' : 'session-row'}
                title={t('sessions.locate')}
                onClick={() => {
                  locate(row.key);
                }}
              >
                <span className={row.suspect ? 'tab-dot suspect' : `tab-dot phase-${row.phase}`} />
                <span className="session-name">{row.label}</span>
                <span className="session-user">{row.user}</span>
                <span className="session-state">{t(row.phaseKey)}</span>
                <span className="session-tunnels">{row.tunnels}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
