import { afterEach, describe, expect, it } from 'vitest';

import { usePrefsStore } from '../stores/prefs';
import type { ThemeMode } from '../types/generated/ThemeMode';
import { buildMenuModel, currentPlatform, formatCombo } from './menu';
import type { MenuActionModel, MenuModel } from './menu';

/** 收集模型里的全部动作条目。 */
function allItems(models: readonly MenuModel[]): readonly MenuActionModel[] {
  const items: MenuActionModel[] = [];
  for (const model of models) {
    items.push(...model.direct);
    for (const submenu of model.submenus) {
      items.push(...submenu.items);
    }
  }
  return items;
}

/** 按动作标识找条目。 */
function findItem(models: readonly MenuModel[], actionId: string): MenuActionModel | undefined {
  return allItems(models).find((item) => item.actionId === actionId);
}

/** 写入一份指定主题的偏好快照。 */
function seedTheme(themeMode: ThemeMode): void {
  usePrefsStore.getState().replace({
    values: {},
    effective: {
      theme_mode: themeMode,
      dark: themeMode === 'dark',
      zoom_percent: 100,
      show_tab_close: true,
      language: 'zh-CN',
    },
  });
}

afterEach(() => {
  usePrefsStore.setState({ snapshot: null });
});

describe('buildMenuModel', () => {
  it('shouldReturnSixMenusInFixedOrder', () => {
    const models = buildMenuModel('windows');
    expect(models.map((model) => model.menu)).toEqual([
      'file',
      'edit',
      'view',
      'session',
      'window',
      'help',
    ]);
  });

  it('shouldPlaceDirectItemsBeforeSubmenus', () => {
    const models = buildMenuModel('windows');
    const view = models.find((model) => model.menu === 'view');
    expect(view).toBeDefined();
    if (view === undefined) {
      return;
    }
    const directIds = view.direct.map((item) => item.actionId);
    expect(directIds).toContain('app.command-palette');
    expect(directIds).toContain('view.layout-left');
    expect(view.submenus.map((submenu) => submenu.submenu)).toContain('split');
  });

  it('shouldExposeSplitActionsInSplitSubmenu', () => {
    const models = buildMenuModel('windows');
    const view = models.find((model) => model.menu === 'view');
    const split = view?.submenus.find((submenu) => submenu.submenu === 'split');
    expect(split).toBeDefined();
    const ids = split?.items.map((item) => item.actionId) ?? [];
    expect(ids).toContain('split.left');
    expect(ids).toContain('split.equalize');
  });

  it('shouldOmitContextOnlyActionsFromMenu', () => {
    const models = buildMenuModel('windows');
    const ids = allItems(models).map((item) => item.actionId);
    expect(ids).not.toContain('session.rename-tab');
    expect(ids).not.toContain('conn.edit');
    expect(ids).not.toContain('sftp.delete');
  });

  it('shouldMarkThemeItemCheckedWhenThemeMatches', () => {
    seedTheme('dark');
    const models = buildMenuModel('windows');
    expect(findItem(models, 'view.theme-dark')?.checked).toBe(true);
    expect(findItem(models, 'view.theme-light')?.checked).toBe(false);
    expect(findItem(models, 'view.theme-auto')?.checked).toBe(false);
  });

  it('shouldKeepDisabledItemsVisible', () => {
    const models = buildMenuModel('windows');
    const gbk = findItem(models, 'session.encoding-gbk');
    expect(gbk).toBeDefined();
    expect(gbk?.enabled).toBe(false);
  });

  it('shouldUsePlatformCombosForCloseWindow', () => {
    const macos = buildMenuModel('macos');
    expect(findItem(macos, 'win.close-window')?.combos).toEqual(['Meta+W']);
    const windows = buildMenuModel('windows');
    expect(findItem(windows, 'win.close-window')?.combos).toEqual(['Alt+F4']);
  });

  it('shouldShowFirstComboForCommandPalette', () => {
    const models = buildMenuModel('windows');
    expect(findItem(models, 'app.command-palette')?.combos).toEqual(['F1', 'Ctrl+Shift+A']);
  });

  it('shouldPlaceQuitAtEndOfFileMenu', () => {
    const models = buildMenuModel('windows');
    const file = models.find((model) => model.menu === 'file');
    const direct = file?.direct ?? [];
    expect(direct[direct.length - 1]?.actionId).toBe('app.quit');
  });

  it('shouldMarkUnwiredActionUnavailable', () => {
    const models = buildMenuModel('windows');
    expect(findItem(models, 'help.about')?.available).toBe(false);
    expect(findItem(models, 'app.quit')?.available).toBe(true);
  });
});

describe('currentPlatform', () => {
  it('shouldReturnKnownPlatformWhenBrowserInfoAbsent', () => {
    expect(['windows', 'macos', 'linux']).toContain(currentPlatform());
  });
});

describe('formatCombo', () => {
  it('shouldKeepCanonicalFormOnWindows', () => {
    expect(formatCombo('Ctrl+Shift+W', 'windows')).toBe('Ctrl+Shift+W');
  });

  it('shouldUseSymbolsOnMacos', () => {
    expect(formatCombo('Meta+W', 'macos')).toBe('⌘W');
    expect(formatCombo('Ctrl+Alt+1', 'macos')).toBe('⌃⌥1');
  });
});
