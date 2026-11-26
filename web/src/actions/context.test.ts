// Ref: TASK-0018 / FR-034、FR-038「菜单与右键菜单同源」
import { describe, expect, it } from 'vitest';

import {
  buildConnectionContextModel,
  buildSplitContextModel,
  buildTabContextModel,
  buildTerminalContextModel,
  contextMenuEntries,
} from './context';
import type { ContextMenuModel } from './context';
import { ACTION_DESCRIPTORS } from './registry';

function idsOf(model: ContextMenuModel): readonly string[] {
  return model.items.map((item) => item.actionId);
}

function itemOf(model: ContextMenuModel, actionId: string) {
  return model.items.find((item) => item.actionId === actionId);
}

describe('buildTabContextModel', () => {
  it('shouldOrderItemsAsDesignSpecifies', () => {
    const model = buildTabContextModel(
      { hasActiveTab: true, reconnectable: true, otherTabs: true, canCloseGroup: true },
      { platform: 'windows' },
    );
    expect(idsOf(model)).toEqual([
      'session.reconnect',
      'win.move-tab-to-new-window',
      'session.rename-tab',
      'split.left',
      'split.right',
      'split.up',
      'split.down',
      'session.close-tab',
      'session.close-other-tabs',
    ]);
  });

  it('shouldDisableReconnectWhenSessionIsLive', () => {
    const model = buildTabContextModel(
      { hasActiveTab: true, reconnectable: false, otherTabs: true, canCloseGroup: true },
      { platform: 'windows' },
    );
    expect(itemOf(model, 'session.reconnect')?.enabled).toBe(false);
  });

  it('shouldDisableCloseOthersWhenOnlyOneTab', () => {
    const model = buildTabContextModel(
      { hasActiveTab: true, reconnectable: true, otherTabs: false, canCloseGroup: true },
      { platform: 'windows' },
    );
    expect(itemOf(model, 'session.close-other-tabs')?.enabled).toBe(false);
  });

  it('shouldShowCloseWindowComboForPlatform', () => {
    const model = buildTabContextModel(
      { hasActiveTab: true, reconnectable: true, otherTabs: true, canCloseGroup: true },
      { platform: 'macos' },
    );
    expect(itemOf(model, 'session.close-tab')?.combos).toEqual(['Ctrl+Shift+W']);
  });
});

describe('buildSplitContextModel', () => {
  it('shouldExposeFiveSplitItems', () => {
    const model = buildSplitContextModel(
      { hasActiveTab: true, canCloseGroup: true },
      { platform: 'windows' },
    );
    expect(idsOf(model)).toEqual([
      'split.left',
      'split.right',
      'split.up',
      'split.down',
      'split.close',
    ]);
  });

  it('shouldDisableSplitWhenGroupIsEmpty', () => {
    const model = buildSplitContextModel(
      { hasActiveTab: false, canCloseGroup: true },
      { platform: 'windows' },
    );
    expect(itemOf(model, 'split.left')?.enabled).toBe(false);
  });
});

describe('buildConnectionContextModel', () => {
  it('shouldExposeConnectionItemsWhenRowIsSelected', () => {
    const model = buildConnectionContextModel('connection', { platform: 'windows' });
    expect(idsOf(model)).toEqual([
      'conn.edit',
      'conn.duplicate',
      'conn.delete',
      'conn.move-to-group',
    ]);
  });

  it('shouldExposeGroupItemsWhenGroupIsSelected', () => {
    const model = buildConnectionContextModel('group', { platform: 'windows' });
    expect(idsOf(model)).toEqual(['conn.new-group', 'conn.rename-group', 'conn.delete-group']);
  });

  it('shouldOnlyOfferNewGroupAtRoot', () => {
    const model = buildConnectionContextModel('root', { platform: 'windows' });
    expect(idsOf(model)).toEqual(['conn.new-group']);
  });
});

describe('buildTerminalContextModel', () => {
  it('shouldExposeCopyPasteAndSelectAllOnly', () => {
    const model = buildTerminalContextModel({ platform: 'windows' });
    expect(idsOf(model)).toEqual(['term.copy', 'term.paste', 'term.select-all']);
  });

  it('shouldDisableCopyWhenNoTerminalHasSelection', () => {
    const model = buildTerminalContextModel({ platform: 'windows' });
    expect(itemOf(model, 'term.copy')?.enabled).toBe(false);
  });
});

describe('contextMenuEntries', () => {
  it('shouldCarryActionIdAndComboHint', () => {
    const model = buildSplitContextModel(
      { hasActiveTab: true, canCloseGroup: true },
      { platform: 'windows' },
    );
    const entries = contextMenuEntries(model);
    const right = entries.find((entry) => !('separator' in entry) && entry.actionId === 'split.right');
    expect(right !== undefined && 'hint' in right ? right.hint : '').toBe('Ctrl+Shift+Backslash');
  });

  it('shouldMarkUnwiredActionAsDisabled', () => {
    const model = buildConnectionContextModel('connection', { platform: 'windows' });
    const entries = contextMenuEntries(model);
    const move = entries.find(
      (entry) => !('separator' in entry) && entry.actionId === 'conn.move-to-group',
    );
    expect(move !== undefined && 'disabled' in move ? move.disabled : false).toBe(true);
  });
});

describe('右键归属', () => {
  it('shouldOnlyReferenceDeclaredActionIds', () => {
    const declared = new Set(ACTION_DESCRIPTORS.map((descriptor) => descriptor.id));
    const models = [
      buildTabContextModel(
        { hasActiveTab: true, reconnectable: true, otherTabs: true, canCloseGroup: true },
        { platform: 'windows' },
      ),
      buildSplitContextModel({ hasActiveTab: true, canCloseGroup: true }, { platform: 'windows' }),
      buildConnectionContextModel('connection', { platform: 'windows' }),
      buildConnectionContextModel('group', { platform: 'windows' }),
      buildTerminalContextModel({ platform: 'windows' }),
    ];
    for (const model of models) {
      for (const item of model.items) {
        expect(declared.has(item.actionId)).toBe(true);
      }
    }
  });
});
