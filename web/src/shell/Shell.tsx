// 应用外壳：菜单栏、左侧面板与窗格区、状态栏。
// Ref: TASK-0004 / DD-0001 4.3.1「应用外壳与状态切片」、TASK-0005 连接清单、TASK-0006 会话窗格

import { useEffect, useLayoutEffect } from 'react';
import type { JSX } from 'react';

import { markShellReady } from '../startup';
import { initMemEvents } from '../stores/mem';
import { usePrefsStore } from '../stores/prefs';
import { initSessionEvents } from '../stores/sessions';
import type { AppInfo } from '../types/generated/AppInfo';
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

/** 偏好缺失时的主题兜底，与出厂暗色一致；正常路径不会用到。 */
const FALLBACK_DARK = true;

export function Shell({ info }: ShellProps): JSX.Element {
  const dark = usePrefsStore((state) => state.snapshot?.effective.dark ?? FALLBACK_DARK);

  // 布局副作用在 DOM 提交后同步执行，隐藏窗口里也不依赖 rAF 或定时器；
  // 宿主收到 shell_ready 后再显示窗口，窗口出现时外壳已经挂载完成。
  useLayoutEffect(() => {
    markShellReady(dark);
  }, [dark]);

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
      <Toasts />
    </div>
  );
}
