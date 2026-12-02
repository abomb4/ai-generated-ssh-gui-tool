// 应用外壳：菜单栏、三面板工作台、状态栏；全局按键路由在此安装。
// Ref: TASK-0004 / DD-0001 4.3.1「应用外壳与状态切片」、TASK-0005 连接清单、TASK-0006 会话窗格
// Ref: TASK-0020 / FR-033、DD-0001 4.3.4「按键解析顺序」
// Ref: TASK-0022 / FR-032、DD-0001 4.1.5「默认绑定合并」
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「面板、视图与工具栏」
// Ref: TASK-0027 / FR-023、FR-026（工具栏挂载在菜单栏与工作台之间）

import { useEffect, useLayoutEffect, useMemo } from 'react';
import type { JSX } from 'react';

import { overriddenActionIds } from '../actions/bindings';
import { APP_KEY_DEPS, installKeyBindings, setHostPlatform } from '../actions/key';
import { describeError } from '../ipc/errors';
import { t } from '../locales';
import { markShellReady } from '../startup';
import { useKeymapStore } from '../stores/keymap';
import { initMemEvents } from '../stores/mem';
import { usePanelStore } from '../stores/panels';
import { usePrefsStore } from '../stores/prefs';
import { initSessionEvents } from '../stores/sessions';
import { useToastStore } from '../stores/toasts';
import { useUiStore } from '../stores/ui';
import type { AppInfo } from '../types/generated/AppInfo';
import { ConnectionsDialogs } from './connections/ConnectionsDialogs';
import { KeysDialog } from './keys/KeysDialog';
import { ContextMenu } from './menu/ContextMenu';
import { MenuBar } from './MenuBar';
import { PanelHost } from './panels/PanelHost';
import { Palette } from './palette/Palette';
import { SnippetsDialog } from './snippets/SnippetsDialog';
import { StatusBar } from './StatusBar';
import { initSessionPrompts } from './terminal/prompts';
import { ToolbarHost } from './ToolbarHost';
import { Toasts } from './Toasts';
import { WindowCloseGuard } from './WindowCloseGuard';

interface ShellProps {
  readonly info: AppInfo | null;
}

/** 偏好缺失时的主题兜底，与出厂暗色一致；正常路径不会用到。 */
const FALLBACK_DARK = true;

export function Shell({ info }: ShellProps): JSX.Element {
  const dark = usePrefsStore((state) => state.snapshot?.effective.dark ?? FALLBACK_DARK);
  const toolbarDock = usePanelStore((state) => state.toolbar.dock);
  const userBindings = useKeymapStore((state) => state.userBindings);
  const overridden = useMemo(() => overriddenActionIds(userBindings), [userBindings]);

  // 布局副作用在 DOM 提交后同步执行，隐藏窗口里也不依赖 rAF 或定时器；
  // 宿主收到 shell_ready 后再显示窗口，窗口出现时外壳已经挂载完成。
  useLayoutEffect(() => {
    markShellReady(dark);
  }, [dark]);

  // 平台值来自宿主 `app_info`；到达后快捷键提示与出厂绑定按平台取用
  useEffect(() => {
    setHostPlatform(info?.platform ?? null);
  }, [info]);

  // 用户绑定：首次加载一次；失败只提示，出厂绑定仍可用
  useEffect(() => {
    void useKeymapStore
      .getState()
      .load()
      .catch((cause: unknown) => {
        useToastStore.getState().push(describeError(cause, t));
      });
  }, []);

  // 全局按键路由：捕获阶段解析组合键，命中动作时先于 xterm 与浏览器执行；
  // 录制组合键期间整条路由暂停
  useEffect(() => {
    return installKeyBindings({
      win: window,
      doc: document,
      deps: APP_KEY_DEPS,
      userBindings,
      overridden,
      isSuspended: () => useUiStore.getState().keysRecording,
    });
  }, [userBindings, overridden]);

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
      {toolbarDock === 'top' ? <ToolbarHost /> : null}
      <div className="shell-body">
        <PanelHost />
      </div>
      {toolbarDock === 'bottom' ? <ToolbarHost /> : null}
      <StatusBar info={info} />
      <ContextMenu />
      <ConnectionsDialogs />
      <Palette />
      <KeysDialog />
      <SnippetsDialog />
      <WindowCloseGuard />
      <Toasts />
    </div>
  );
}
