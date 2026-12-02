import { beforeEach, describe, expect, it } from 'vitest';

import { hasMessage } from '../locales';
import {
  createDefaultPanels,
  createDefaultToolbar,
  DEFAULT_HOMES,
  usePanelStore,
} from '../stores/panels';
import {
  ACTION_DESCRIPTORS,
  ActionRegistryError,
  MENU_ORDER,
  assertRegistry,
  defaultCombosFor,
  validateRegistry,
} from './registry';
import type { ActionDescriptor } from './registry';

/** 构造一条合法声明，供负向用例覆盖单个字段。 */
function makeDescriptor(
  overrides: Partial<ActionDescriptor> & Pick<ActionDescriptor, 'id' | 'domain'>,
): ActionDescriptor {
  return {
    id: overrides.id,
    domain: overrides.domain,
    titleKey: overrides.titleKey ?? `action.${overrides.id}`,
    menu: overrides.menu ?? null,
    contexts: overrides.contexts ?? [],
    scope: overrides.scope ?? 'global',
    defaultCombos: overrides.defaultCombos ?? [],
    platformCombos: overrides.platformCombos ?? null,
    enabledWhen: overrides.enabledWhen ?? null,
    checkedWhen: overrides.checkedWhen ?? null,
  };
}

/** 把六个菜单都补上，让用例只关注被测规则。 */
function withAllMenus(descriptors: readonly ActionDescriptor[]): readonly ActionDescriptor[] {
  const filled: ActionDescriptor[] = [...descriptors];
  for (const menu of MENU_ORDER) {
    const exists = filled.some((descriptor) => descriptor.menu?.menu === menu);
    if (exists) {
      continue;
    }
    filled.push(
      makeDescriptor({ id: `app.${menu}-filler`, domain: 'app', menu: { menu, submenu: null } }),
    );
  }
  return filled;
}

describe('ACTION_DESCRIPTORS', () => {
  it('shouldDeclareSeventyThreeActionsWhenLoaded', () => {
    expect(ACTION_DESCRIPTORS).toHaveLength(73);
  });

  it('shouldHaveUniqueIdsWhenDeclared', () => {
    const ids = new Set(ACTION_DESCRIPTORS.map((descriptor) => descriptor.id));
    expect(ids.size).toBe(ACTION_DESCRIPTORS.length);
  });

  it('shouldPassValidationWhenBuiltIn', () => {
    expect(validateRegistry(ACTION_DESCRIPTORS, hasMessage)).toEqual([]);
  });

  it('shouldUseActionDotIdAsTitleKey', () => {
    for (const descriptor of ACTION_DESCRIPTORS) {
      expect(descriptor.titleKey).toBe(`action.${descriptor.id}`);
      expect(hasMessage(descriptor.titleKey)).toBe(true);
    }
  });

  it('shouldInjectPlatformCombosWhenDeclared', () => {
    const closeWindow = ACTION_DESCRIPTORS.find((descriptor) => descriptor.id === 'win.close-window');
    expect(closeWindow).toBeDefined();
    if (closeWindow === undefined) {
      return;
    }
    expect(defaultCombosFor(closeWindow, 'windows')).toEqual(['Alt+F4']);
    expect(defaultCombosFor(closeWindow, 'macos')).toEqual(['Meta+W']);
    expect(defaultCombosFor(closeWindow, 'linux')).toEqual(['Alt+F4']);
  });
});

describe('validateRegistry', () => {
  it('shouldReportDuplicateIdWhenDeclaredTwice', () => {
    const first = makeDescriptor({ id: 'conn.new', domain: 'conn', menu: { menu: 'file', submenu: null } });
    const second = makeDescriptor({ id: 'conn.new', domain: 'conn', menu: { menu: 'file', submenu: null } });
    const problems = validateRegistry(withAllMenus([first, second]), hasMessage);
    expect(problems.some((problem) => problem.includes('动作标识重复'))).toBe(true);
  });

  it('shouldReportMissingTitleKeyWhenMessageAbsent', () => {
    const descriptor = makeDescriptor({ id: 'conn.new', domain: 'conn', menu: { menu: 'file', submenu: null } });
    const problems = validateRegistry(withAllMenus([descriptor]), () => false);
    expect(problems.some((problem) => problem.includes('缺少文案键'))).toBe(true);
  });

  it('shouldReportActionWithoutAnyEntry', () => {
    const descriptor = makeDescriptor({ id: 'sftp.rename', domain: 'sftp', scope: 'panel' });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('动作没有任何入口'))).toBe(true);
  });

  it('shouldReportDuplicateContextWhenDeclaredTwice', () => {
    const descriptor = makeDescriptor({
      id: 'conn.edit',
      domain: 'conn',
      contexts: ['connection', 'connection'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('右键归属重复'))).toBe(true);
  });

  it('shouldReportConflictWhenSameComboInSameScope', () => {
    const first = makeDescriptor({
      id: 'conn.new',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+N'],
    });
    const second = makeDescriptor({
      id: 'conn.quick',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+N'],
    });
    const problems = validateRegistry(withAllMenus([first, second]), hasMessage);
    expect(problems.some((problem) => problem.includes('组合键跨动作冲突'))).toBe(true);
  });

  it('shouldAllowSameComboWhenScopesDiffer', () => {
    const globalAction = makeDescriptor({
      id: 'conn.new',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+N'],
    });
    const panelAction = makeDescriptor({
      id: 'sftp.refresh',
      domain: 'sftp',
      scope: 'panel',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+N'],
    });
    const problems = validateRegistry(withAllMenus([globalAction, panelAction]), hasMessage);
    expect(problems.some((problem) => problem.includes('组合键跨动作冲突'))).toBe(false);
  });

  it('shouldRejectBareCtrlWhenActionIsNotTermCopy', () => {
    const descriptor = makeDescriptor({
      id: 'conn.quick',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Q'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('裸 Ctrl'))).toBe(true);
  });

  it('shouldRejectBareNonFunctionKeyWhenNoModifier', () => {
    const descriptor = makeDescriptor({
      id: 'conn.quick',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['A'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('只有 F1 至 F12 可裸用'))).toBe(true);
  });

  it('shouldRejectBareFunctionKeyAboveF12WhenDeclared', () => {
    const descriptor = makeDescriptor({
      id: 'conn.quick',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['F13'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('只有 F1 至 F12 可裸用'))).toBe(true);
  });

  it('shouldAllowBareCtrlWhenActionAndComboMatchException', () => {
    const descriptor = makeDescriptor({
      id: 'term.copy',
      domain: 'term',
      scope: 'terminal',
      menu: { menu: 'edit', submenu: null },
      defaultCombos: ['Ctrl+C'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('裸 Ctrl'))).toBe(false);
  });

  it('shouldRejectBareCtrlWhenExceptionActionUsesOtherCombo', () => {
    const descriptor = makeDescriptor({
      id: 'term.copy',
      domain: 'term',
      scope: 'terminal',
      menu: { menu: 'edit', submenu: null },
      defaultCombos: ['Ctrl+Q'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('裸 Ctrl'))).toBe(true);
  });

  it('shouldRejectSameComboRepeatedWithinAction', () => {
    const descriptor = makeDescriptor({
      id: 'conn.new',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+N', 'Ctrl+Shift+N'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('同一动作内组合键重复'))).toBe(true);
  });

  it('shouldRejectDefaultAndPlatformCombosTogether', () => {
    const descriptor = makeDescriptor({
      id: 'win.close-window',
      domain: 'win',
      menu: { menu: 'window', submenu: null },
      defaultCombos: ['Alt+F4'],
      platformCombos: {
        windows: ['Alt+F4'],
        macos: ['Meta+W'],
        linux: ['Alt+F4'],
      },
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('同时声明了'))).toBe(true);
  });

  it('shouldRejectModifierOrderWhenNotCanonical', () => {
    const descriptor = makeDescriptor({
      id: 'conn.new',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Shift+Ctrl+N'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('修饰键顺序或重复有误'))).toBe(true);
  });

  it('shouldRejectUnknownModifierWhenDeclared', () => {
    const descriptor = makeDescriptor({
      id: 'conn.new',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Hyper+N'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('未知修饰键'))).toBe(true);
  });

  it('shouldSkipDomainCoverageWhenDomainIsTun', () => {
    const descriptor = makeDescriptor({ id: 'tun.none', domain: 'tun', menu: null });
    const problems = validateRegistry(withAllMenus([descriptor]), () => true);
    expect(problems.some((problem) => problem.includes('动作域没有落在任何一级菜单：tun'))).toBe(false);
  });

  it('shouldRejectMoreThanFourCombosWhenDeclared', () => {
    const descriptor = makeDescriptor({
      id: 'conn.quick',
      domain: 'conn',
      menu: { menu: 'file', submenu: null },
      defaultCombos: ['Ctrl+Shift+1', 'Ctrl+Shift+2', 'Ctrl+Shift+3', 'Ctrl+Shift+4', 'Ctrl+Shift+5'],
    });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('出厂键位超过'))).toBe(true);
  });

  it('shouldReportDomainWhenNoMenuPlacement', () => {
    const descriptor = makeDescriptor({ id: 'conn.new', domain: 'conn', menu: null });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('动作域没有落在任何一级菜单'))).toBe(true);
  });

  it('shouldReportMenuWhenNoActionPlaced', () => {
    const descriptor = makeDescriptor({ id: 'help.about', domain: 'help', menu: { menu: 'help', submenu: null } });
    const problems = validateRegistry([descriptor], hasMessage);
    expect(problems.filter((problem) => problem.includes('一级菜单没有任何动作'))).toHaveLength(5);
  });

  it('shouldReportPrefixMismatchWhenDomainDiffersFromId', () => {
    const descriptor = makeDescriptor({ id: 'conn.new', domain: 'sftp', menu: { menu: 'file', submenu: null } });
    const problems = validateRegistry(withAllMenus([descriptor]), hasMessage);
    expect(problems.some((problem) => problem.includes('动作域与标识前缀不一致'))).toBe(true);
  });
});

describe('assertRegistry', () => {
  it('shouldThrowWithProblemListWhenRegistryInvalid', () => {
    const descriptor = makeDescriptor({ id: 'conn.new', domain: 'conn', menu: null });
    let caught: unknown = null;
    try {
      assertRegistry([descriptor], hasMessage);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ActionRegistryError);
    if (caught instanceof ActionRegistryError) {
      expect(caught.problems.length).toBeGreaterThan(0);
    }
  });

  it('shouldNotThrowWhenRegistryValid', () => {
    expect(() => assertRegistry(ACTION_DESCRIPTORS, hasMessage)).not.toThrow();
  });
});

/** 按标识取一条内置动作声明；用例只读其勾选与启用条件。 */
function descriptorOf(id: string): ActionDescriptor {
  const found = ACTION_DESCRIPTORS.find((descriptor) => descriptor.id === id);
  if (found === undefined) {
    throw new Error(`注册表缺少动作：${id}`);
  }
  return found;
}

describe('工具栏动作：勾选与启用', () => {
  beforeEach(() => {
    usePanelStore.setState({
      ...createDefaultPanels(),
      homes: DEFAULT_HOMES,
      toolbar: createDefaultToolbar(),
    });
  });

  it('shouldCheckCurrentDock', () => {
    expect(descriptorOf('view.dock-bottom').checkedWhen?.()).toBe(true);
    expect(descriptorOf('view.dock-top').checkedWhen?.()).toBe(false);

    usePanelStore.getState().setToolbarDock('top');

    expect(descriptorOf('view.dock-bottom').checkedWhen?.()).toBe(false);
    expect(descriptorOf('view.dock-top').checkedWhen?.()).toBe(true);
  });

  it('shouldCheckRowVisibilityAndLock', () => {
    expect(descriptorOf('view.toolbar-send').checkedWhen?.()).toBe(true);
    expect(descriptorOf('view.toolbar-lock').checkedWhen?.()).toBe(true);

    usePanelStore.getState().toggleToolbar('send');
    usePanelStore.getState().toggleToolbarLock();

    expect(descriptorOf('view.toolbar-send').checkedWhen?.()).toBe(false);
    expect(descriptorOf('view.toolbar-lock').checkedWhen?.()).toBe(false);
  });

  it('shouldDisableLockAndDockWhenNoToolbarVisible', () => {
    expect(descriptorOf('view.toolbar-lock').enabledWhen?.()).toBe(true);

    usePanelStore.getState().toggleToolbar('send');
    usePanelStore.getState().toggleToolbar('quick');

    expect(descriptorOf('view.toolbar-lock').enabledWhen?.()).toBe(false);
    expect(descriptorOf('view.dock-top').enabledWhen?.()).toBe(false);
    expect(descriptorOf('view.dock-bottom').enabledWhen?.()).toBe(false);
  });
});

