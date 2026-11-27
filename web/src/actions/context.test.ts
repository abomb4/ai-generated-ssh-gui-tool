// Ref: TASK-0018 / FR-034、FR-038「菜单与右键菜单同源」
// 右键成员只由注册表的 `contexts` 声明，本文件守护「模型成员集合 == 声明该目标的动作集合」。
import { describe, expect, it } from 'vitest';

import {
  buildConnectionContextModel,
  buildGroupContextModel,
  buildSplitContextModel,
  buildTabContextModel,
  buildTerminalContextModel,
  contextMenuEntries,
} from './context';
import type { ContextMenuModel } from './context';
import { ACTION_DESCRIPTORS } from './registry';
import type { ContextTarget } from './registry';

/** 标签右键的完整事实，用例只改被测字段。 */
const TAB_FACTS = {
  hasActiveTab: true,
  reconnectable: true,
  otherTabs: true,
};

/** 分屏右键的完整事实。 */
const SPLIT_FACTS = { hasActiveTab: true, canCloseGroup: true };

function idsOf(model: ContextMenuModel): readonly string[] {
  return model.items.map((item) => item.actionId);
}

function declaredIn(target: ContextTarget): readonly string[] {
  return ACTION_DESCRIPTORS.filter((descriptor) => descriptor.contexts.includes(target)).map(
    (descriptor) => descriptor.id,
  );
}

function itemOf(model: ContextMenuModel, actionId: string) {
  return model.items.find((item) => item.actionId === actionId);
}

function sorted(values: readonly string[]): readonly string[] {
  return [...values].sort();
}

describe('右键成员与注册表一致', () => {
  it('shouldMatchDeclaredTabMembers', () => {
    const model = buildTabContextModel(TAB_FACTS, { platform: 'windows' });
    expect(sorted(idsOf(model))).toEqual(sorted(declaredIn('tab')));
  });

  it('shouldMatchDeclaredSplitMembers', () => {
    const model = buildSplitContextModel(SPLIT_FACTS, { platform: 'windows' });
    expect(sorted(idsOf(model))).toEqual(sorted(declaredIn('split')));
  });

  it('shouldMatchDeclaredConnectionMembers', () => {
    const model = buildConnectionContextModel({ platform: 'windows' });
    expect(sorted(idsOf(model))).toEqual(sorted(declaredIn('connection')));
  });

  it('shouldMatchDeclaredGroupMembers', () => {
    const model = buildGroupContextModel({ hasGroup: true }, { platform: 'windows' });
    expect(sorted(idsOf(model))).toEqual(sorted(declaredIn('group')));
  });

  it('shouldMatchDeclaredTerminalMembers', () => {
    const model = buildTerminalContextModel({ platform: 'windows' });
    expect(sorted(idsOf(model))).toEqual(sorted(declaredIn('terminal')));
  });

  it('shouldDeclareFileRightClickForSftpEntries', () => {
    expect(sorted(declaredIn('file'))).toEqual(
      sorted([
        'sftp.upload',
        'sftp.download',
        'sftp.new-folder',
        'sftp.rename',
        'sftp.delete',
        'sftp.chmod',
        'sftp.chown',
      ]),
    );
  });
});

describe('buildTabContextModel', () => {
  it('shouldOrderItemsAsDesignSpecifies', () => {
    const model = buildTabContextModel(TAB_FACTS, { platform: 'windows' });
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
      { ...TAB_FACTS, reconnectable: false },
      { platform: 'windows' },
    );
    expect(itemOf(model, 'session.reconnect')?.enabled).toBe(false);
  });

  it('shouldDisableCloseOthersWhenOnlyOneTab', () => {
    const model = buildTabContextModel(
      { ...TAB_FACTS, otherTabs: false },
      { platform: 'windows' },
    );
    expect(itemOf(model, 'session.close-other-tabs')?.enabled).toBe(false);
  });

  it('shouldShowCloseWindowComboForPlatform', () => {
    const model = buildTabContextModel(TAB_FACTS, { platform: 'macos' });
    expect(itemOf(model, 'session.close-tab')?.combos).toEqual(['Ctrl+Shift+W']);
  });
});

describe('buildSplitContextModel', () => {
  it('shouldExposeFiveSplitItemsInOrder', () => {
    const model = buildSplitContextModel(SPLIT_FACTS, { platform: 'windows' });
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
  it('shouldExposeRowItemsInOrder', () => {
    const model = buildConnectionContextModel({ platform: 'windows' });
    expect(idsOf(model)).toEqual([
      'conn.edit',
      'conn.duplicate',
      'conn.delete',
      'conn.move-to-group',
    ]);
  });
});

describe('buildGroupContextModel', () => {
  it('shouldExposeGroupItemsInOrder', () => {
    const model = buildGroupContextModel({ hasGroup: true }, { platform: 'windows' });
    expect(idsOf(model)).toEqual(['conn.new-group', 'conn.rename-group', 'conn.delete-group']);
  });

  it('shouldDisableRenameAndDeleteOnBlankArea', () => {
    const model = buildGroupContextModel({ hasGroup: false }, { platform: 'windows' });
    expect(itemOf(model, 'conn.new-group')?.enabled).toBe(true);
    expect(itemOf(model, 'conn.rename-group')?.enabled).toBe(false);
    expect(itemOf(model, 'conn.delete-group')?.enabled).toBe(false);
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
    const model = buildSplitContextModel(SPLIT_FACTS, { platform: 'windows' });
    const entries = contextMenuEntries(model);
    const right = entries.find((entry) => !('separator' in entry) && entry.actionId === 'split.right');
    expect(right !== undefined && 'hint' in right ? right.hint : '').toBe('Ctrl+Shift+Backslash');
  });

  it('shouldMarkUnwiredActionAsDisabled', () => {
    const model = buildConnectionContextModel({ platform: 'windows' });
    const entries = contextMenuEntries(model);
    const move = entries.find(
      (entry) => !('separator' in entry) && entry.actionId === 'conn.move-to-group',
    );
    expect(move !== undefined && 'disabled' in move ? move.disabled : false).toBe(true);
  });
});
