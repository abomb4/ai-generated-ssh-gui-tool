// Ref: TASK-0018 / FR-034、FR-038「四类入口同源，点选按动作标识分发」
// Ref: TASK-0023 / FR-035（面板显隐与视图切换）
// Ref: TASK-0024 / FR-025、FR-035（快捷命令入口与面板页签的参数化操作）
import { beforeEach, describe, expect, it } from 'vitest';

import { collectGroups, findGroup } from '../shell/layout/tree';
import { registerTerminalController } from '../shell/terminal/controllers';
import { createDefaultLayout, useLayoutStore } from '../stores/layout';
import {
  createDefaultPanels,
  createDefaultToolbar,
  DEFAULT_HOMES,
  usePanelStore,
} from '../stores/panels';
import { useSessionsStore } from '../stores/sessions';
import { useUiStore } from '../stores/ui';
import { isActionWired, invokeAction } from './invoke';
import { PANEL_CLOSE_VIEW_ACTION, PANEL_MOVE_VIEW_ACTIONS } from './panel-menu';

function reset(): void {
  useUiStore.setState({
    connectionEditor: null,
    groupDialog: null,
    renamingTabKey: null,
    paletteOpen: false,
    paletteRecent: [],
    keysDialogOpen: false,
    keysRecording: false,
    snippetsOpen: false,
  });
  useSessionsStore.setState({ tabs: [], activeKey: null, pending: new Map() });
  useLayoutStore.setState(createDefaultLayout());
  usePanelStore.setState({
    ...createDefaultPanels(),
    homes: DEFAULT_HOMES,
    toolbar: createDefaultToolbar(),
  });
}

function root() {
  return useLayoutStore.getState().root;
}

function groupCount(): number {
  return collectGroups(root()).length;
}

function focusedGroupId(): string {
  return useLayoutStore.getState().focusGroupId;
}

function activeTab(): string | null {
  const group = findGroup(root(), focusedGroupId());
  return group === null ? null : group.activeTab;
}

beforeEach(reset);

describe('isActionWired', () => {
  it('shouldReportWiredAction', () => {
    expect(isActionWired('session.close-tab')).toBe(true);
  });

  it('shouldReportUnwiredAction', () => {
    expect(isActionWired('help.about')).toBe(false);
  });
});

describe('invokeAction：面板与视图', () => {
  it('shouldTogglePanelVisibilityWhenLayoutActionInvoked', () => {
    expect(invokeAction('view.layout-right')).toBe(true);
    expect(usePanelStore.getState().right.visible).toBe(true);
    expect(invokeAction('view.layout-right')).toBe(true);
    expect(usePanelStore.getState().right.visible).toBe(false);
  });

  it('shouldShowHiddenPanelWhenViewActionInvoked', () => {
    expect(invokeAction('view.show-transfers')).toBe(true);
    const panels = usePanelStore.getState();
    expect(panels.right.visible).toBe(true);
    expect(panels.right.active).toBe('transfers');
  });

  it('shouldReportViewActionsAsWired', () => {
    expect(isActionWired('view.show-files')).toBe(true);
    expect(isActionWired('view.layout-left')).toBe(true);
  });

  it('shouldMovePanelViewWhenPanelTabMenuInvoked', () => {
    expect(invokeAction(PANEL_MOVE_VIEW_ACTIONS.right, { view: 'sessions' })).toBe(true);
    expect(usePanelStore.getState().right.views).toContain('sessions');
    expect(usePanelStore.getState().left.views).not.toContain('sessions');
  });

  it('shouldClosePanelViewWhenPanelTabMenuInvoked', () => {
    expect(invokeAction(PANEL_CLOSE_VIEW_ACTION, { view: 'sessions' })).toBe(true);
    expect(usePanelStore.getState().left.views).not.toContain('sessions');
  });

  it('shouldReportFalseWhenPanelTabActionHasNoView', () => {
    expect(invokeAction(PANEL_CLOSE_VIEW_ACTION)).toBe(false);
  });
});

describe('invokeAction：快捷命令管理', () => {
  it('shouldOpenSnippetsDialogWhenInvoked', () => {
    expect(invokeAction('app.quick-commands')).toBe(true);
    expect(useUiStore.getState().snippetsOpen).toBe(true);
  });

  it('shouldIgnoreWhenSnippetsDialogAlreadyOpen', () => {
    useUiStore.setState({ snippetsOpen: true });
    expect(invokeAction('app.quick-commands')).toBe(false);
  });

  it('shouldOpenSnippetsAfterPaletteClosed', () => {
    useUiStore.getState().openPalette();
    expect(invokeAction('app.quick-commands')).toBe(false);
    useUiStore.getState().closePalette();
    expect(invokeAction('app.quick-commands')).toBe(true);
    expect(useUiStore.getState().snippetsOpen).toBe(true);
  });
});

describe('invokeAction：命令面板', () => {
  it('shouldOpenPaletteWhenActionInvoked', () => {
    expect(invokeAction('app.command-palette')).toBe(true);
    expect(useUiStore.getState().paletteOpen).toBe(true);
  });
});

describe('invokeAction：快捷键一览', () => {
  it('shouldOpenKeysDialogWhenInvoked', () => {
    expect(invokeAction('help.keys')).toBe(true);
    expect(useUiStore.getState().keysDialogOpen).toBe(true);
  });

  it('shouldIgnoreWhenKeysDialogAlreadyOpen', () => {
    useUiStore.setState({ keysDialogOpen: true });
    expect(invokeAction('help.keys')).toBe(false);
    expect(useUiStore.getState().keysDialogOpen).toBe(true);
  });
});

describe('invokeAction：目标缺失', () => {
  it('shouldReturnFalseWhenActionHasNoHandler', () => {
    expect(invokeAction('help.about')).toBe(false);
  });

  it('shouldRejectConnectionEditWithoutTarget', () => {
    expect(invokeAction('conn.edit')).toBe(false);
    expect(useUiStore.getState().connectionEditor).toBeNull();
  });

  it('shouldRejectGroupRenameWithoutTarget', () => {
    expect(invokeAction('conn.rename-group')).toBe(false);
    expect(useUiStore.getState().groupDialog).toBeNull();
  });

  it('shouldRejectTerminalActionWhenNoTerminalIsMounted', () => {
    expect(invokeAction('term.copy', { tabKey: 'missing' })).toBe(false);
  });
});

describe('invokeAction：标签', () => {
  it('shouldStartTabRenameWithTargetTab', () => {
    const executed = invokeAction('session.rename-tab', { tabKey: 'tab-3' });
    expect(executed).toBe(true);
    expect(useUiStore.getState().renamingTabKey).toBe('tab-3');
  });

  it('shouldCycleTabsInBothDirections', () => {
    const first = useLayoutStore.getState().openTab('c1', 'a');
    const second = useLayoutStore.getState().openTab('c1', 'b');
    expect(invokeAction('session.next-tab')).toBe(true);
    expect(activeTab()).toBe(first);
    expect(invokeAction('session.prev-tab')).toBe(true);
    expect(activeTab()).toBe(second);
  });

  it('shouldDoNothingWhenGroupHasNoTab', () => {
    expect(invokeAction('session.next-tab')).toBe(false);
  });

  it('shouldKeepOnlyTargetTabWhenClosingOthers', () => {
    const groupId = focusedGroupId();
    const keep = useLayoutStore.getState().openTab('c1', 'a');
    useLayoutStore.getState().openTab('c1', 'b');
    useLayoutStore.getState().openTab('c1', 'c');
    expect(invokeAction('session.close-other-tabs', { tabKey: keep, groupId })).toBe(true);
    const group = findGroup(root(), groupId);
    expect(group?.tabs).toEqual([keep]);
    expect(useSessionsStore.getState().tabs).toHaveLength(1);
  });

  it('shouldRaiseReconnectTickWhenReconnecting', () => {
    const key = useLayoutStore.getState().openTab('c1', 'a');
    expect(invokeAction('session.reconnect', { tabKey: key })).toBe(true);
    const tab = useSessionsStore.getState().tabs.find((item) => item.key === key);
    expect(tab?.reconnectTick).toBe(1);
  });
});

describe('invokeAction：分屏', () => {
  it('shouldCreateAndCloseSplitAroundCopiedSession', () => {
    useLayoutStore.getState().openTab('c1', 'a');
    expect(invokeAction('split.right')).toBe(true);
    expect(groupCount()).toBe(2);
    const created = focusedGroupId();
    expect(invokeAction('split.close', { groupId: created })).toBe(true);
    expect(groupCount()).toBe(1);
  });

  it('shouldRefuseSplitWhenGroupIsEmpty', () => {
    const before = groupCount();
    expect(invokeAction('split.left')).toBe(true);
    expect(groupCount()).toBe(before);
  });

  it('shouldStepFocusForwardAndBackward', () => {
    useLayoutStore.getState().openTab('c1', 'a');
    const firstGroup = focusedGroupId();
    useLayoutStore.getState().splitWithCopy('right');
    const secondGroup = focusedGroupId();
    expect(secondGroup).not.toBe(firstGroup);
    expect(invokeAction('split.prev-focus')).toBe(true);
    expect(focusedGroupId()).toBe(firstGroup);
    expect(invokeAction('split.next-focus')).toBe(true);
    expect(focusedGroupId()).toBe(secondGroup);
  });

  it('shouldEqualizeParentRatios', () => {
    useLayoutStore.getState().openTab('c1', 'a');
    useLayoutStore.getState().splitWithCopy('right');
    const tree = root();
    expect(tree.kind).toBe('split');
    if (tree.kind !== 'split') {
      return;
    }
    useLayoutStore.getState().setRatios(tree.id, [0.8, 0.2]);
    expect(invokeAction('split.equalize', { groupId: focusedGroupId() })).toBe(true);
    const next = root();
    expect(next.kind).toBe('split');
    if (next.kind !== 'split') {
      return;
    }
    expect(next.ratios).toEqual([0.5, 0.5]);
  });
});

describe('invokeAction：终端', () => {
  it('shouldForwardEachTerminalActionToRegisteredController', () => {
    const calls: string[] = [];
    const dispose = registerTerminalController('solo', {
      copySelection: () => {
        calls.push('copy');
      },
      paste: () => {
        calls.push('paste');
      },
      selectAll: () => {
        calls.push('selectAll');
      },
      clear: () => {
        calls.push('clear');
      },
      openFind: () => {
        calls.push('find');
      },
      focusInput: () => {
        // 聚焦入口由命令面板在关闭后直接调用，不经动作分发，这里只满足控制器契约
      },
      hasSelection: () => true,
    });
    try {
      expect(invokeAction('term.copy', { tabKey: 'solo' })).toBe(true);
      expect(invokeAction('term.paste', { tabKey: 'solo' })).toBe(true);
      expect(invokeAction('term.select-all', { tabKey: 'solo' })).toBe(true);
      expect(invokeAction('term.clear', { tabKey: 'solo' })).toBe(true);
      expect(invokeAction('term.find', { tabKey: 'solo' })).toBe(true);
    } finally {
      dispose();
    }
    expect(calls).toEqual(['copy', 'paste', 'selectAll', 'clear', 'find']);
  });
});

describe('invokeAction：连接与窗口', () => {
  it('shouldOpenConnectionEditorAtGroupWhenCreatingConnection', () => {
    const executed = invokeAction('conn.new', { groupId: 'grp-9' });
    expect(executed).toBe(true);
    expect(useUiStore.getState().connectionEditor).toEqual({ kind: 'new', groupId: 'grp-9' });
  });

  it('shouldOpenGroupDialogWhenCreatingGroup', () => {
    expect(invokeAction('conn.new-group', { groupId: 'grp-1' })).toBe(true);
    expect(useUiStore.getState().groupDialog).toEqual({ mode: 'create', parentId: 'grp-1' });
  });

  it('shouldNotThrowWhenWindowApiIsUnavailable', () => {
    expect(invokeAction('app.quit')).toBe(true);
  });

  it('shouldNotThrowWhenClosingWindowFromMenu', () => {
    expect(invokeAction('win.close-window')).toBe(true);
  });
});

describe('invokeAction：工具栏', () => {
  it('shouldToggleRowVisibility', () => {
    expect(invokeAction('view.toolbar-send')).toBe(true);
    expect(usePanelStore.getState().toolbar.visible.send).toBe(false);

    expect(invokeAction('view.toolbar-quick')).toBe(true);
    expect(usePanelStore.getState().toolbar.visible.quick).toBe(false);
  });

  it('shouldToggleLock', () => {
    expect(invokeAction('view.toolbar-lock')).toBe(true);
    expect(usePanelStore.getState().toolbar.locked).toBe(false);
  });

  it('shouldSwitchDock', () => {
    expect(invokeAction('view.dock-top')).toBe(true);
    expect(usePanelStore.getState().toolbar.dock).toBe('top');

    expect(invokeAction('view.dock-bottom')).toBe(true);
    expect(usePanelStore.getState().toolbar.dock).toBe('bottom');
  });
});

