// 窗格区：固定单分屏的标签条与终端视图。
// Ref: TASK-0006 / DD-0001 4.3.1、4.3.2「标签条与右键菜单」、8.1「S3 先用固定单 group 承载」
//
// 所有标签的视图常驻挂载，只切显隐；卸载会触发会话关闭，切标签不该重连。

import { useEffect, useState } from 'react';
import type { JSX } from 'react';

import { t } from '../locales';
import { tabLabel, useSessionsStore } from '../stores/sessions';
import { TerminalView } from './terminal/TerminalView';

interface TabMenu {
  readonly key: string;
  readonly x: number;
  readonly y: number;
}

/** 可重连的相位：异常断开或失败后保留标签，由菜单重建。 */
const RECONNECTABLE_PHASES = new Set(['closed', 'failed']);

export function SessionsPane(): JSX.Element {
  const tabs = useSessionsStore((state) => state.tabs);
  const activeKey = useSessionsStore((state) => state.activeKey);
  const activate = useSessionsStore((state) => state.activate);
  const close = useSessionsStore((state) => state.close);
  const reconnect = useSessionsStore((state) => state.reconnect);
  const open = useSessionsStore((state) => state.open);
  const [menu, setMenu] = useState<TabMenu | null>(null);

  useEffect(() => {
    if (menu === null) {
      return;
    }
    const dismiss = (): void => {
      setMenu(null);
    };
    window.addEventListener('click', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('click', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [menu]);

  if (tabs.length === 0) {
    return (
      <main className="workspace">
        <p className="workspace-empty">{t('shell.empty')}</p>
      </main>
    );
  }

  return (
    <main className="workspace workspace-tabs">
      <div className="tabstrip" role="tablist">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            role="tab"
            aria-selected={tab.key === activeKey}
            className={tab.key === activeKey ? 'tab-item active' : 'tab-item'}
            onClick={() => {
              activate(tab.key);
            }}
            onDoubleClick={() => {
              open(tab.connId, tab.title);
            }}
            onMouseDown={(event) => {
              if (event.button === 1) {
                event.preventDefault();
              }
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                close(tab.key);
              }
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ key: tab.key, x: event.clientX, y: event.clientY });
            }}
          >
            <span className={`tab-dot phase-${tab.phase}`} />
            <span className="tab-title">{tabLabel(tab)}</span>
            <button
              type="button"
              className="tab-close"
              title={t('session.tab.close')}
              onClick={(event) => {
                event.stopPropagation();
                close(tab.key);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="tab-body">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            className={tab.key === activeKey ? 'tab-pane active' : 'tab-pane'}
          >
            <TerminalView
              key={`${tab.key}-${tab.generation}`}
              tabKey={tab.key}
              connId={tab.connId}
              active={tab.key === activeKey}
              reconnectFrom={tab.reconnectFrom}
            />
          </div>
        ))}
      </div>
      {menu === null ? null : (
        <div className="tab-menu" style={{ left: menu.x, top: menu.y }} role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const tab = tabs.find((item) => item.key === menu.key);
              if (tab !== undefined) {
                open(tab.connId, tab.title);
              }
              setMenu(null);
            }}
          >
            {t('session.menu.duplicate')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={
              !RECONNECTABLE_PHASES.has(
                tabs.find((tab) => tab.key === menu.key)?.phase ?? 'ready',
              )
            }
            onClick={() => {
              reconnect(menu.key);
              setMenu(null);
            }}
          >
            {t('session.menu.reconnect')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close(menu.key);
              setMenu(null);
            }}
          >
            {t('session.menu.close')}
          </button>
        </div>
      )}
    </main>
  );
}
