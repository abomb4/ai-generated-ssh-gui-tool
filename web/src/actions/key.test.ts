// Ref: TASK-0020 / FR-033、DD-0001 4.3.4、TP-033
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「焦点归属」（RV-0007 R-001）
import { describe, expect, it } from 'vitest';

import {
  comboFromEvent,
  currentPlatform,
  focusAreaFromProbe,
  normalizeCombo,
  resolveKey,
  setHostPlatform,
} from './key';
import type { KeyBindingDeps, KeyContext, KeyEventLike } from './key';
import type { ActionDescriptor } from './registry';

/** 构造一条合法声明，用例只关心被测字段。 */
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

const FIND = descriptor({
  id: 'term.find',
  domain: 'term',
  scope: 'terminal',
  defaultCombos: ['Ctrl+Shift+F'],
});

const REFRESH = descriptor({
  id: 'sftp.refresh',
  domain: 'sftp',
  scope: 'panel',
  defaultCombos: ['F5'],
});

const PALETTE = descriptor({
  id: 'app.command-palette',
  domain: 'app',
  scope: 'global',
  defaultCombos: ['F1'],
});

const CLOSE_WINDOW = descriptor({
  id: 'win.close-window',
  domain: 'win',
  scope: 'global',
  platformCombos: {
    windows: ['Alt+F4'],
    macos: ['Meta+W'],
    linux: ['Alt+F4'],
  },
});

const FIXTURE_DESCRIPTORS: readonly ActionDescriptor[] = [
  PALETTE,
  CLOSE_TAB,
  FIND,
  REFRESH,
  CLOSE_WINDOW,
];

function depsFor(
  descriptors: readonly ActionDescriptor[] = FIXTURE_DESCRIPTORS,
  isWired: (actionId: string) => boolean = () => true,
): KeyBindingDeps {
  return { descriptors, isWired };
}

function context(overrides: Partial<KeyContext> = {}): KeyContext {
  return {
    focus: 'pane',
    imeActive: false,
    hasSelection: false,
    platform: 'windows',
    userBindings: new Map(),
    deps: depsFor(),
    ...overrides,
  };
}

function keyEvent(overrides: Partial<KeyEventLike> = {}): KeyEventLike {
  return {
    type: 'keydown',
    code: 'KeyW',
    key: 'w',
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...overrides,
  };
}

describe('normalizeCombo', () => {
  it('shouldNormalizeThreeWritingsToSameCombo', () => {
    expect(normalizeCombo('Ctrl+Shift+w')).toBe('Ctrl+Shift+W');
    expect(normalizeCombo('Shift+Ctrl+W')).toBe('Ctrl+Shift+W');
    expect(normalizeCombo('Ctrl+Shift+W')).toBe('Ctrl+Shift+W');
  });

  it('shouldNormalizeSymbolsFromLiteralCharacters', () => {
    expect(normalizeCombo('Ctrl+Shift+\\')).toBe('Ctrl+Shift+Backslash');
    expect(normalizeCombo('Ctrl+Shift+-')).toBe('Ctrl+Shift+Minus');
    expect(normalizeCombo('Ctrl+Shift+,')).toBe('Ctrl+Shift+Comma');
  });

  it('shouldReorderAndDedupeModifiers', () => {
    expect(normalizeCombo('Shift+Alt+Ctrl+Semicolon')).toBe('Ctrl+Alt+Shift+Semicolon');
    expect(normalizeCombo('Ctrl+Ctrl+W')).toBe('Ctrl+W');
  });

  it('shouldAllowBareFunctionKey', () => {
    expect(normalizeCombo('f5')).toBe('F5');
    expect(normalizeCombo('Shift+F6')).toBe('Shift+F6');
  });

  it('shouldAcceptEveryDocumentedPrimaryKey', () => {
    const named = [
      'Up',
      'Down',
      'Left',
      'Right',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'Insert',
      'Delete',
      'Tab',
      'Enter',
      'Space',
      'Escape',
      'Backspace',
    ];
    for (const name of named) {
      expect(normalizeCombo(`Ctrl+${name}`)).toBe(`Ctrl+${name}`);
    }
    const symbols: readonly (readonly [string, string])[] = [
      ['Comma', 'Comma'],
      ['Period', 'Period'],
      ['Slash', 'Slash'],
      ['Backslash', 'Backslash'],
      ['Minus', 'Minus'],
      ['Equal', 'Equal'],
      ['Semicolon', 'Semicolon'],
      ['Quote', 'Quote'],
      ['BracketLeft', 'BracketLeft'],
      ['BracketRight', 'BracketRight'],
      ['Backquote', 'Backquote'],
    ];
    for (const [name, canonical] of symbols) {
      expect(normalizeCombo(`Ctrl+${name}`)).toBe(`Ctrl+${canonical}`);
    }
    const literals: readonly (readonly [string, string])[] = [
      [',', 'Comma'],
      ['.', 'Period'],
      ['/', 'Slash'],
      ['\\', 'Backslash'],
      ['-', 'Minus'],
      ['=', 'Equal'],
      [';', 'Semicolon'],
      ["'", 'Quote'],
      ['[', 'BracketLeft'],
      [']', 'BracketRight'],
      ['`', 'Backquote'],
    ];
    for (const [literal, canonical] of literals) {
      expect(normalizeCombo(`Ctrl+${literal}`)).toBe(`Ctrl+${canonical}`);
    }
    for (let index = 1; index <= 24; index += 1) {
      expect(normalizeCombo(`F${index}`)).toBe(`F${index}`);
    }
  });

  it('shouldRejectBareLetterModifierOnlyAndUnknownKey', () => {
    expect(normalizeCombo('W')).toBeNull();
    expect(normalizeCombo('Ctrl')).toBeNull();
    expect(normalizeCombo('Ctrl+Shift')).toBeNull();
    expect(normalizeCombo('Ctrl+Nope')).toBeNull();
    expect(normalizeCombo('Ctrl++')).toBeNull();
  });
});

describe('comboFromEvent', () => {
  it('shouldReadPhysicalKeyCode', () => {
    expect(comboFromEvent(keyEvent({ ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+W');
  });

  it('shouldMapBackslashAndMinusCodes', () => {
    expect(comboFromEvent(keyEvent({ code: 'Backslash', ctrlKey: true, shiftKey: true }))).toBe(
      'Ctrl+Shift+Backslash',
    );
    expect(comboFromEvent(keyEvent({ code: 'Minus', ctrlKey: true, shiftKey: true }))).toBe(
      'Ctrl+Shift+Minus',
    );
  });

  it('shouldReturnNullWhenKeyupOrUnknownCode', () => {
    expect(comboFromEvent(keyEvent({ type: 'keyup', ctrlKey: true }))).toBeNull();
    expect(comboFromEvent(keyEvent({ code: 'Numpad1', ctrlKey: true }))).toBeNull();
    expect(comboFromEvent(keyEvent({ code: '', ctrlKey: true }))).toBeNull();
  });

  it('shouldReturnNullWhenNoModifier', () => {
    expect(comboFromEvent(keyEvent())).toBeNull();
    expect(comboFromEvent(keyEvent({ code: 'F5' }))).toBe('F5');
  });
});

describe('resolveKey', () => {
  it('shouldSendBareCtrlToTerminalWhenNoBinding', () => {
    const resolution = resolveKey(keyEvent({ ctrlKey: true }), context());
    expect(resolution).toEqual({ kind: 'terminal', reason: 'bare-ctrl' });
  });

  it('shouldPreferUserBindingOverBareCtrl', () => {
    const userBindings = new Map([['session.close-tab', ['Ctrl+W']]]);
    const resolution = resolveKey(keyEvent({ ctrlKey: true }), context({ userBindings }));
    expect(resolution).toEqual({
      kind: 'action',
      actionId: 'session.close-tab',
      source: 'user',
      combo: 'Ctrl+W',
    });
  });

  it('shouldSuppressFactoryBindingWhenActionHasUserEntry', () => {
    const overridden = new Set(['session.close-tab']);
    const resolution = resolveKey(
      keyEvent({ ctrlKey: true, shiftKey: true }),
      context({ overridden }),
    );
    expect(resolution).toEqual({ kind: 'default' });
  });

  it('shouldHitFactoryBindingWhenTerminalFocused', () => {
    const resolution = resolveKey(keyEvent({ ctrlKey: true, shiftKey: true }), context());
    expect(resolution).toEqual({
      kind: 'action',
      actionId: 'session.close-tab',
      source: 'factory',
      combo: 'Ctrl+Shift+W',
    });
  });

  it('shouldIgnoreTerminalScopeWhenFocusOutsidePane', () => {
    const event = keyEvent({ code: 'KeyF', key: 'f', ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ focus: 'panel' }))).toEqual({ kind: 'default' });
  });

  it('shouldHitPanelScopeOnlyWhenPanelFocused', () => {
    const event = keyEvent({ code: 'F5', key: 'F5' });
    expect(resolveKey(event, context({ focus: 'panel' }))).toEqual({
      kind: 'action',
      actionId: 'sftp.refresh',
      source: 'factory',
      combo: 'F5',
    });
    expect(resolveKey(event, context({ focus: 'pane' }))).toEqual({ kind: 'default' });
  });

  it('shouldKeepWindowShortcutOffWhenDialogOpen', () => {
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ focus: 'dialog' }))).toEqual({ kind: 'default' });
  });

  it('shouldKeepGlobalShortcutOnWhenDialogOpen', () => {
    const event = keyEvent({ code: 'F1', key: 'F1' });
    expect(resolveKey(event, context({ focus: 'dialog' }))).toEqual({
      kind: 'action',
      actionId: 'app.command-palette',
      source: 'factory',
      combo: 'F1',
    });
  });

  it('shouldCopyWhenSelectionPresentAndInterruptOtherwise', () => {
    const event = keyEvent({ code: 'KeyC', key: 'c', ctrlKey: true });
    expect(resolveKey(event, context({ hasSelection: true }))).toEqual({
      kind: 'copy',
      combo: 'Ctrl+C',
    });
    expect(resolveKey(event, context({ hasSelection: false }))).toEqual({
      kind: 'terminal',
      reason: 'interrupt',
    });
  });

  it('shouldNotInterceptDuringIme', () => {
    const event = keyEvent({ code: 'F1', key: 'F1' });
    expect(resolveKey(event, context({ imeActive: true }))).toEqual({
      kind: 'terminal',
      reason: 'ime',
    });
    expect(resolveKey(keyEvent({ code: 'F1', key: 'F1', isComposing: true }), context())).toEqual({
      kind: 'terminal',
      reason: 'ime',
    });
  });

  it('shouldSkipDisabledAction', () => {
    const disabled = descriptor({
      id: 'session.close-tab',
      domain: 'session',
      scope: 'window',
      defaultCombos: ['Ctrl+Shift+W'],
      enabledWhen: () => false,
    });
    const deps = depsFor([disabled]);
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ deps }))).toEqual({ kind: 'default' });
  });

  it('shouldSkipUnwiredAction', () => {
    const deps = depsFor(FIXTURE_DESCRIPTORS, () => false);
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ deps }))).toEqual({ kind: 'default' });
  });

  it('shouldPreferUserBindingOverFactoryBinding', () => {
    const userBindings = new Map([['app.command-palette', ['Ctrl+Shift+W']]]);
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ userBindings }))).toEqual({
      kind: 'action',
      actionId: 'app.command-palette',
      source: 'user',
      combo: 'Ctrl+Shift+W',
    });
  });

  it('shouldReturnDefaultWhenComboNotBound', () => {
    const event = keyEvent({ code: 'KeyQ', key: 'q', ctrlKey: true, altKey: true });
    expect(resolveKey(event, context())).toEqual({ kind: 'default' });
  });

  it('shouldPickFactoryComboByPlatform', () => {
    const metaW = keyEvent({ metaKey: true });
    expect(resolveKey(metaW, context({ platform: 'macos' }))).toEqual({
      kind: 'action',
      actionId: 'win.close-window',
      source: 'factory',
      combo: 'Meta+W',
    });
    expect(resolveKey(metaW, context({ platform: 'windows' }))).toEqual({ kind: 'default' });
    const altF4 = keyEvent({ code: 'F4', key: 'F4', altKey: true });
    expect(resolveKey(altF4, context({ platform: 'windows' }))).toEqual({
      kind: 'action',
      actionId: 'win.close-window',
      source: 'factory',
      combo: 'Alt+F4',
    });
  });
});

describe('焦点区域归类', () => {
  it('shouldPreferDialogOverEverything', () => {
    expect(
      focusAreaFromProbe({ dialogOpen: true, inPane: true, inPanel: true, inToolbar: true }),
    ).toBe('dialog');
  });

  it('shouldPreferPaneOverPanelAndToolbar', () => {
    expect(
      focusAreaFromProbe({ dialogOpen: false, inPane: true, inPanel: true, inToolbar: true }),
    ).toBe('pane');
  });

  it('shouldClassifyPanelToolbarAndNone', () => {
    expect(
      focusAreaFromProbe({ dialogOpen: false, inPane: false, inPanel: true, inToolbar: false }),
    ).toBe('panel');
    expect(
      focusAreaFromProbe({ dialogOpen: false, inPane: false, inPanel: false, inToolbar: true }),
    ).toBe('toolbar');
    expect(
      focusAreaFromProbe({ dialogOpen: false, inPane: false, inPanel: false, inToolbar: false }),
    ).toBe('none');
  });
});

describe('焦点不在已标记区域', () => {
  it('shouldKeepWindowShortcutWhenFocusIsNone', () => {
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ focus: 'none' }))).toEqual({
      kind: 'action',
      actionId: 'session.close-tab',
      source: 'factory',
      combo: 'Ctrl+Shift+W',
    });
  });

  it('shouldNotRunPanelScopeWhenFocusIsNone', () => {
    const event = keyEvent({ code: 'F5', key: 'F5' });
    expect(resolveKey(event, context({ focus: 'none' }))).toEqual({ kind: 'default' });
  });

  it('shouldAllowWindowScopeWhenToolbarFocused', () => {
    const event = keyEvent({ ctrlKey: true, shiftKey: true });
    expect(resolveKey(event, context({ focus: 'toolbar' }))).toEqual({
      kind: 'action',
      actionId: 'session.close-tab',
      source: 'factory',
      combo: 'Ctrl+Shift+W',
    });
  });
});

describe('currentPlatform', () => {
  it('shouldPreferHostPlatformAndFallBackAfterReset', () => {
    setHostPlatform('macos');
    expect(currentPlatform()).toBe('macos');
    setHostPlatform(null);
    expect(['windows', 'macos', 'linux']).toContain(currentPlatform());
  });

  it('shouldIgnoreUnknownHostValue', () => {
    const fallback = currentPlatform();
    setHostPlatform('solaris');
    expect(currentPlatform()).toBe(fallback);
    setHostPlatform(null);
  });
});
