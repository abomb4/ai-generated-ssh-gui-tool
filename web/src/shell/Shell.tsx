// 应用外壳：菜单栏、左侧面板与窗格区、状态栏。
// Ref: TASK-0004 / DD-0001 4.3.1「应用外壳与状态切片」、TASK-0005 连接清单、TASK-0006 会话窗格

import { useEffect } from 'react';
import type { JSX } from 'react';

import type { AppInfo } from '../types/generated/AppInfo';
import { initMemEvents } from '../stores/mem';
import { initSessionEvents } from '../stores/sessions';
import { isConfirmBlocked, useConfirmBlockStore } from '../stores/confirm';
import { ConnectionsPanel } from './connections/ConnectionsPanel';
import { LayoutView } from './layout/LayoutView';
import { ContextMenu } from './menu/ContextMenu';
import { MenuBar } from './MenuBar';
import { StatusBar } from './StatusBar';
import { initSessionPrompts } from './terminal/prompts';
import { Toasts } from './Toasts';
import { WindowCloseGuard } from './WindowCloseGuard';

interface ShellProps {
  readonly info: AppInfo | null;
}

/** 确认子窗口存活期间的透明遮罩：拦截父窗口的指针交互，配合子窗口形成模态语义。 */
function ConfirmBlocker(): JSX.Element | null {
  const blocked = useConfirmBlockStore(isConfirmBlocked);
  if (!blocked) {
    return null;
  }
  return <div className="confirm-blocker" />;
}

export function Shell({ info }: ShellProps): JSX.Element {
  useEffect(() => {
    let disposeEvents: (() => void) | null = null;
    let disposePrompts: (() => void) | null = null;
    let disposeMem: (() => void) | null = null;
    let cancelled = false;

    void (async () => {
      const events = await initSessionEvents();
      const prompts = await initSessionPrompts();
      const mem = await initMemEvents();
      if (cancelled) {
        events();
        prompts();
        mem();
        return;
      }
      disposeEvents = events;
      disposePrompts = prompts;
      disposeMem = mem;
    })();

    return () => {
      cancelled = true;
      disposeEvents?.();
      disposePrompts?.();
      disposeMem?.();
    };
  }, []);

  return (
    <div className="shell">
      <MenuBar />
      <div className="shell-body">
        <ConnectionsPanel />
        <LayoutView />
      </div>
      <StatusBar info={info} />
      <ContextMenu />
      <WindowCloseGuard />
      <ConfirmBlocker />
      <Toasts />
    </div>
  );
}
