// Ref: TASK-0018 / FR-034、FR-038「四类入口同源，点选按动作标识分发」
import { beforeEach, describe, expect, it } from 'vitest';

import { useUiStore } from '../stores/ui';
import { isActionWired, invokeAction } from './invoke';

beforeEach(() => {
  useUiStore.setState({ connectionEditor: null, groupDialog: null, renamingTabKey: null });
});

describe('isActionWired', () => {
  it('shouldReportWiredAction', () => {
    expect(isActionWired('session.close-tab')).toBe(true);
  });

  it('shouldReportUnwiredAction', () => {
    expect(isActionWired('help.about')).toBe(false);
  });
});

describe('invokeAction', () => {
  it('shouldReturnFalseWhenActionHasNoHandler', () => {
    expect(invokeAction('help.about')).toBe(false);
  });

  it('shouldStartTabRenameWithTargetTab', () => {
    const executed = invokeAction('session.rename-tab', { tabKey: 'tab-3' });
    expect(executed).toBe(true);
    expect(useUiStore.getState().renamingTabKey).toBe('tab-3');
  });

  it('shouldOpenConnectionEditorAtGroupWhenCreatingConnection', () => {
    const executed = invokeAction('conn.new', { groupId: 'grp-9' });
    expect(executed).toBe(true);
    expect(useUiStore.getState().connectionEditor).toEqual({ kind: 'new', groupId: 'grp-9' });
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

  it('shouldNotThrowWhenWindowApiIsUnavailable', () => {
    expect(invokeAction('app.quit')).toBe(true);
  });

  it('shouldNotThrowWhenClosingWindowFromMenu', () => {
    expect(invokeAction('win.close-window')).toBe(true);
  });
});
