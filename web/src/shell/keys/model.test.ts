// Ref: TASK-0022 / FR-032、DD-0001 4.3.4「冲突检测」、7.3 TP-053
import { describe, expect, it } from 'vitest';

import { ACTION_DESCRIPTORS } from '../../actions/registry';
import type { ActionDescriptor } from '../../actions/registry';
import { t } from '../../locales';
import type { Keybinding } from '../../types/generated/Keybinding';
import {
  addCombo,
  bareCtrlCombos,
  buildBindingRows,
  changedBindings,
  describeComboIssue,
  draftFromRows,
  isBareCtrlCombo,
  removeCombo,
} from './model';

/** 构造一条只关心键位与作用域的声明。 */
function descriptor(
  input: Pick<ActionDescriptor, 'id' | 'domain' | 'scope'> & Partial<ActionDescriptor>,
): ActionDescriptor {
  return {
    id: input.id,
    domain: input.domain,
    titleKey: input.titleKey ?? `action.${input.id}`,
    menu: input.menu ?? null,
    contexts: input.contexts ?? [],
    scope: input.scope,
    defaultCombos: input.defaultCombos ?? [],
    platformCombos: input.platformCombos ?? null,
    enabledWhen: input.enabledWhen ?? null,
    checkedWhen: input.checkedWhen ?? null,
  };
}

const CLOSE_TAB = descriptor({
  id: 'session.close-tab',
  domain: 'session',
  scope: 'window',
  defaultCombos: ['Ctrl+Shift+W'],
});

const CLOSE_SPLIT = descriptor({
  id: 'split.close',
  domain: 'split',
  scope: 'window',
  defaultCombos: ['Ctrl+Shift+X'],
});

const REFRESH = descriptor({
  id: 'sftp.refresh',
  domain: 'sftp',
  scope: 'panel',
  defaultCombos: ['F5'],
});

const NEW_TAB = descriptor({
  id: 'session.new-tab',
  domain: 'session',
  scope: 'global',
  defaultCombos: [],
});

const DESCRIPTORS: readonly ActionDescriptor[] = [CLOSE_TAB, CLOSE_SPLIT, REFRESH, NEW_TAB];

/** 构造一条用户绑定。 */
function binding(
  actionId: string,
  combos: readonly string[],
  scope: Keybinding['scope'],
): Keybinding {
  return { action_id: actionId, combos: [...combos], scope };
}

describe('buildBindingRows', () => {
  it('shouldUseFactoryCombosWhenNoUserEntry', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    expect(rows).toHaveLength(DESCRIPTORS.length);
    expect(rows[0]?.combos).toEqual(['Ctrl+Shift+W']);
    expect(rows[0]?.overridden).toBe(false);
  });

  it('shouldOverrideFactoryCombosAndKeepExplicitUnbind', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding('session.close-tab', ['Ctrl+W'], 'window'),
      binding('split.close', [], 'window'),
    ]);
    expect(rows[0]?.combos).toEqual(['Ctrl+W']);
    expect(rows[0]?.overridden).toBe(true);
    expect(rows[1]?.combos).toEqual([]);
    expect(rows[1]?.overridden).toBe(true);
  });

  it('shouldAppendStaleRowsWhenActionIsUnknown', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding('session.removed', ['Ctrl+Alt+9'], 'global'),
    ]);
    const stale = rows[rows.length - 1];
    expect(stale?.actionId).toBe('session.removed');
    expect(stale?.stale).toBe(true);
    expect(stale?.titleKey).toBe(null);
    expect(stale?.combos).toEqual(['Ctrl+Alt+9']);
  });

  it('shouldBuildOneRowPerRegistryAction', () => {
    const rows = buildBindingRows(ACTION_DESCRIPTORS, 'windows', []);
    expect(rows).toHaveLength(ACTION_DESCRIPTORS.length);
    expect(rows.every((row) => !row.stale)).toBe(true);
  });
});

describe('addCombo', () => {
  it('shouldRejectFifthComboWithLimitIssue', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding('session.new-tab', ['Ctrl+Shift+T', 'Ctrl+Shift+Y', 'Ctrl+Shift+U'], 'global'),
    ]);
    const draft = draftFromRows(rows);
    const first = addCombo(rows, draft, 'session.new-tab', 'Ctrl+Shift+I');
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const next = new Map(draft).set('session.new-tab', first.combos);
    const fifth = addCombo(rows, next, 'session.new-tab', 'Ctrl+Shift+O');
    expect(fifth).toEqual({
      ok: false,
      issue: 'limit',
      combo: 'Ctrl+Shift+O',
      ownerActionId: null,
    });
  });

  it('shouldRejectDuplicateComboWithinAction', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.close-tab', 'Ctrl+Shift+W');
    expect(outcome).toEqual({
      ok: false,
      issue: 'duplicate',
      combo: 'Ctrl+Shift+W',
      ownerActionId: 'session.close-tab',
    });
  });

  it('shouldRejectCrossActionConflictInSameScope', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.close-tab', 'Ctrl+Shift+X');
    expect(outcome).toEqual({
      ok: false,
      issue: 'conflict',
      combo: 'Ctrl+Shift+X',
      ownerActionId: 'split.close',
    });
  });

  it('shouldAllowSameComboInDifferentScope', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.new-tab', 'F5');
    expect(outcome.ok).toBe(true);
  });

  it('shouldRejectEditingStaleRow', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding('session.removed', ['Ctrl+Alt+9'], 'global'),
    ]);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.removed', 'Ctrl+Alt+8');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) {
      return;
    }
    expect(outcome.issue).toBe('unavailable');
    expect(describeComboIssue(outcome, rows, t)).toBe(t('keys.issue.unavailable'));
  });
});

describe('describeComboIssue', () => {
  it('shouldExplainLimitWhenActionAlreadyHasFourCombos', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding(
        'session.new-tab',
        ['Ctrl+Shift+T', 'Ctrl+Shift+Y', 'Ctrl+Shift+U', 'Ctrl+Shift+I'],
        'global',
      ),
    ]);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.new-tab', 'Ctrl+Shift+O');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) {
      return;
    }
    const message = describeComboIssue(outcome, rows, t);
    expect(message).toBe(t('keys.issue.limit'));
    expect(message).toContain('4');
  });

  it('shouldNameOwnerWhenConflictHappens', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.close-tab', 'Ctrl+Shift+X');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) {
      return;
    }
    const message = describeComboIssue(outcome, rows, t);
    expect(message).toContain('Ctrl+Shift+X');
    expect(message).toContain(t('action.split.close'));
  });

  it('shouldReturnEmptyWhenAddSucceeds', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const outcome = addCombo(rows, draftFromRows(rows), 'session.new-tab', 'Ctrl+Shift+N');
    expect(describeComboIssue(outcome, rows, t)).toBe('');
  });
});

describe('removeCombo', () => {
  it('shouldLeaveEmptyCombosForExplicitUnbind', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const draft = removeCombo(draftFromRows(rows), 'session.close-tab', 'Ctrl+Shift+W');
    const changes = changedBindings(rows, draft);
    expect(changes).toEqual([{ action_id: 'session.close-tab', combos: [], scope: 'window' }]);
  });
});

describe('changedBindings', () => {
  it('shouldReturnOnlyChangedActionsInRowOrder', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', []);
    const draft = new Map(draftFromRows(rows));
    draft.set('sftp.refresh', ['F5', 'Ctrl+Alt+5']);
    draft.set('session.new-tab', ['Ctrl+Shift+N']);
    expect(changedBindings(rows, draft)).toEqual([
      { action_id: 'sftp.refresh', combos: ['F5', 'Ctrl+Alt+5'], scope: 'panel' },
      { action_id: 'session.new-tab', combos: ['Ctrl+Shift+N'], scope: 'global' },
    ]);
  });

  it('shouldIgnoreStaleRows', () => {
    const rows = buildBindingRows(DESCRIPTORS, 'windows', [
      binding('session.removed', ['Ctrl+Alt+9'], 'global'),
    ]);
    const draft = new Map(draftFromRows(rows));
    draft.set('session.removed', ['Ctrl+Alt+8']);
    expect(changedBindings(rows, draft)).toEqual([]);
  });
});

describe('bareCtrl', () => {
  it('shouldDetectOnlyCtrlPlusPrimaryKey', () => {
    expect(isBareCtrlCombo('Ctrl+W')).toBe(true);
    expect(isBareCtrlCombo('Ctrl+Shift+W')).toBe(false);
    expect(isBareCtrlCombo('Ctrl+Alt+W')).toBe(false);
    expect(isBareCtrlCombo('Alt+W')).toBe(false);
    expect(isBareCtrlCombo('F1')).toBe(false);
  });

  it('shouldListBareCtrlCombosInOrder', () => {
    expect(bareCtrlCombos(['Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+V'])).toEqual(['Ctrl+W', 'Ctrl+V']);
  });
});
