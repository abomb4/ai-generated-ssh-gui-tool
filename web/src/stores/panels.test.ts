// Ref: TASK-0023 / FR-035、TP-037、TP-062、DD-0001 4.3.5
// Ref: TASK-0028 / FR-026（工具栏显隐、排序、锁定与停靠）
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clampPanelSize,
  createDefaultPanels,
  createDefaultToolbar,
  DEFAULT_HOMES,
  isViewActive,
  panelOfView,
  reorderToolbars,
  usePanelStore,
} from './panels';

function reset(): void {
  usePanelStore.setState({
    ...createDefaultPanels(),
    homes: DEFAULT_HOMES,
    toolbar: createDefaultToolbar(),
  });
}

function state(): ReturnType<typeof usePanelStore.getState> {
  return usePanelStore.getState();
}

describe('面板切片：出厂状态', () => {
  beforeEach(reset);

  it('shouldStartFromFactoryOwnership', () => {
    const panels = state();
    expect(panels.left.visible).toBe(true);
    expect(panels.left.views).toEqual(['connections', 'sessions', 'files']);
    expect(panels.left.active).toBe('connections');
    expect(panels.left.size).toBe(264);
    expect(panels.right.visible).toBe(false);
    expect(panels.right.views).toEqual(['transfers']);
    expect(panels.bottom.visible).toBe(false);
    expect(panels.bottom.views).toEqual(['sendlog', 'notices']);
  });
});

describe('面板切片：视图迁移', () => {
  beforeEach(reset);

  it('shouldMoveViewWithoutDuplicating', () => {
    state().moveView('files', 'right');
    expect(state().left.views).toEqual(['connections', 'sessions']);
    expect(state().right.views).toEqual(['transfers', 'files']);
    expect(state().right.active).toBe('files');
    expect(state().right.visible).toBe(true);
    expect(panelOfView(state(), 'files')).toBe('right');
  });

  it('shouldHideSourcePanelWhenLastViewMovesAway', () => {
    state().moveView('transfers', 'left');
    expect(state().right.visible).toBe(false);
    expect(state().right.views).toEqual([]);
    expect(state().right.active).toBeNull();
  });

  it('shouldKeepSourcePanelHiddenWhenItWasHidden', () => {
    state().closeView('sendlog');
    expect(state().bottom.visible).toBe(false);
    state().moveView('notices', 'left');
    expect(state().bottom.visible).toBe(false);
    expect(state().bottom.views).toEqual([]);
  });

  it('shouldRestoreToLastHomeAfterMoveAndClose', () => {
    state().moveView('files', 'right');
    state().closeView('files');
    expect(state().right.views).toEqual(['transfers']);
    state().showView('files');
    expect(panelOfView(state(), 'files')).toBe('right');
    expect(state().right.visible).toBe(true);
    expect(state().right.active).toBe('files');
  });

  it('shouldReturnToFactoryHomeAfterReset', () => {
    state().moveView('files', 'right');
    state().reset();
    expect(panelOfView(state(), 'files')).toBe('left');
    expect(state().right.visible).toBe(false);
  });
});

describe('面板切片：显示与关闭视图', () => {
  beforeEach(reset);

  it('shouldShowHiddenPanelWhenViewShown', () => {
    state().showView('transfers');
    expect(state().right.visible).toBe(true);
    expect(state().right.active).toBe('transfers');
    expect(isViewActive(state(), 'transfers')).toBe(true);
  });

  it('shouldKeepEmptyPanelVisibleWhenLastViewClosed', () => {
    state().showView('sendlog');
    expect(state().bottom.visible).toBe(true);
    state().closeView('sendlog');
    expect(state().bottom.visible).toBe(true);
    state().closeView('notices');
    expect(state().bottom.views).toEqual([]);
    expect(state().bottom.visible).toBe(true);
    expect(state().bottom.active).toBeNull();
  });

  it('shouldAddViewBackToEmptyPanel', () => {
    state().closeView('sendlog');
    state().closeView('notices');
    state().addView('bottom', 'notices');
    expect(state().bottom.views).toEqual(['notices']);
    expect(state().bottom.active).toBe('notices');
    expect(state().bottom.visible).toBe(true);
  });

  it('shouldMoveViewIntoPanelWhenAdding', () => {
    state().addView('bottom', 'files');
    expect(state().left.views).toEqual(['connections', 'sessions']);
    expect(state().bottom.views).toEqual(['sendlog', 'notices', 'files']);
    expect(state().bottom.active).toBe('files');
    expect(state().bottom.visible).toBe(true);
  });

  it('shouldRestoreClosedViewToFactoryPanel', () => {
    state().closeView('sessions');
    expect(state().left.views).toEqual(['connections', 'files']);
    state().showView('sessions');
    expect(panelOfView(state(), 'sessions')).toBe('left');
    expect(state().left.active).toBe('sessions');
  });

  it('shouldReportInactiveViewWhenPanelHidden', () => {
    expect(isViewActive(state(), 'transfers')).toBe(false);
  });
});

describe('面板切片：可见性与尺寸', () => {
  beforeEach(reset);

  it('shouldTogglePanelVisibility', () => {
    state().togglePanel('right');
    expect(state().right.visible).toBe(true);
    state().togglePanel('right');
    expect(state().right.visible).toBe(false);
  });

  it('shouldToggleEmptyPanel', () => {
    state().showView('sendlog');
    state().closeView('sendlog');
    state().closeView('notices');
    expect(state().bottom.visible).toBe(true);
    state().togglePanel('bottom');
    expect(state().bottom.visible).toBe(false);
    state().togglePanel('bottom');
    expect(state().bottom.visible).toBe(true);
  });

  it('shouldClampWidthBetweenBounds', () => {
    state().setSize('left', 150);
    expect(state().left.size).toBe(200);
    state().setSize('left', 900);
    expect(state().left.size).toBe(600);
  });

  it('shouldClampHeightBetweenBounds', () => {
    state().setSize('bottom', 100);
    expect(state().bottom.size).toBe(120);
    state().setSize('bottom', 900);
    expect(state().bottom.size).toBe(600);
  });

  it('shouldExposeClampForBothDirections', () => {
    expect(clampPanelSize('right', 200)).toBe(200);
    expect(clampPanelSize('bottom', 600)).toBe(600);
    expect(clampPanelSize('bottom', 601)).toBe(600);
  });
});

describe('面板切片：工具栏', () => {
  beforeEach(reset);

  it('shouldStartBottomDockedLockedWithSendFirst', () => {
    const toolbar = state().toolbar;
    expect(toolbar.dock).toBe('bottom');
    expect(toolbar.locked).toBe(true);
    expect(toolbar.order).toEqual(['send', 'quick']);
    expect(toolbar.visible).toEqual({ send: true, quick: true });
  });

  it('shouldToggleEachRowIndependently', () => {
    state().toggleToolbar('quick');
    expect(state().toolbar.visible.quick).toBe(false);
    expect(state().toolbar.visible.send).toBe(true);

    state().toggleToolbar('quick');
    expect(state().toolbar.visible.quick).toBe(true);
  });

  it('shouldSwapOrderWhenDroppedOnOtherRow', () => {
    state().reorderToolbars('send', 'quick');
    expect(state().toolbar.order).toEqual(['quick', 'send']);

    state().reorderToolbars('quick', 'send');
    expect(state().toolbar.order).toEqual(['send', 'quick']);
  });

  it('shouldKeepOrderWhenDropIsNoOp', () => {
    expect(reorderToolbars(['send', 'quick'], 'send', 'send')).toEqual(['send', 'quick']);
  });

  it('shouldSwitchDockAndLock', () => {
    state().setToolbarDock('top');
    expect(state().toolbar.dock).toBe('top');

    state().toggleToolbarLock();
    expect(state().toolbar.locked).toBe(false);
  });

  it('shouldRestoreToolbarOnReset', () => {
    state().toggleToolbar('send');
    state().setToolbarDock('top');
    state().reorderToolbars('send', 'quick');

    state().reset();

    expect(state().toolbar).toEqual({
      visible: { send: true, quick: true },
      order: ['send', 'quick'],
      dock: 'bottom',
      locked: true,
    });
  });
});

