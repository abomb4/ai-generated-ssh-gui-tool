// 窗格区：固定单分屏的标签条与终端视图。
// Ref: TASK-0006 / DD-0001 4.3.1、8.1「S3 先用固定单 group 承载」
//
// 多分屏与拖拽留到后续切片；这里只有一条标签条 + 一个终端。

import type { JSX } from 'react';

import { t } from '../locales';
import { useSessionsStore } from '../stores/sessions';
import { TerminalView } from './terminal/TerminalView';

export function SessionsPane(): JSX.Element {
  const tabs = useSessionsStore((state) => state.tabs);
  const activeKey = useSessionsStore((state) => state.activeKey);
  const activate = useSessionsStore((state) => state.activate);
  const close = useSessionsStore((state) => state.close);

  const active = tabs.find((tab) => tab.key === activeKey) ?? null;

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
          >
            <span className={`tab-dot phase-${tab.phase}`} />
            <span className="tab-title">{tab.title}</span>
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
        {active === null ? null : (
          <TerminalView key={active.key} tabKey={active.key} connId={active.connId} />
        )}
      </div>
    </main>
  );
}
