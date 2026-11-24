// 应用外壳：菜单栏、左侧面板与窗格区、状态栏。
// Ref: TASK-0004 / DD-0001 4.3.1「应用外壳与状态切片」、TASK-0005 连接清单

import type { JSX } from 'react';

import { t } from '../locales';
import type { AppInfo } from '../types/generated/AppInfo';
import { ConnectionsPanel } from './connections/ConnectionsPanel';
import { MenuBar } from './MenuBar';
import { StatusBar } from './StatusBar';
import { Toasts } from './Toasts';

interface ShellProps {
  readonly info: AppInfo | null;
}

export function Shell({ info }: ShellProps): JSX.Element {
  return (
    <div className="shell">
      <MenuBar />
      <div className="shell-body">
        <ConnectionsPanel />
        <main className="workspace">
          <p className="workspace-empty">{t('shell.empty')}</p>
        </main>
      </div>
      <StatusBar info={info} />
      <Toasts />
    </div>
  );
}
