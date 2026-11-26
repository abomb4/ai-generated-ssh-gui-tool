// Ref: TASK-0007 / FR-012「右键菜单全局唯一」；TASK-0018 / FR-038「条目只引用动作」
import { beforeEach, describe, expect, it } from 'vitest';

import { useUiStore } from '../../stores/ui';
import { useMenuStore } from './menu';

function reset(): void {
  useMenuStore.setState({ menu: null });
  useUiStore.setState({ renamingTabKey: null });
}

describe('全局右键菜单', () => {
  beforeEach(reset);

  it('shouldReplaceExistingMenuWhenOpenedAgain', () => {
    const { openMenu } = useMenuStore.getState();
    openMenu(10, 20, [{ actionId: 'session.close-tab', label: '甲' }]);
    openMenu(30, 40, [{ actionId: 'session.close-tab', label: '乙' }]);
    const menu = useMenuStore.getState().menu;
    expect(menu?.x).toBe(30);
    expect(menu?.y).toBe(40);
    expect(menu?.entries).toHaveLength(1);
    const entry = menu?.entries[0];
    expect(entry !== undefined && 'label' in entry ? entry.label : '').toBe('乙');
  });

  it('shouldCloseMenu', () => {
    const { openMenu, closeMenu } = useMenuStore.getState();
    openMenu(0, 0, [{ actionId: 'session.close-tab', label: '甲' }]);
    closeMenu();
    expect(useMenuStore.getState().menu).toBeNull();
  });

  it('shouldKeepSeparatorEntries', () => {
    const { openMenu } = useMenuStore.getState();
    openMenu(1, 2, [
      { actionId: 'session.close-tab', label: '甲' },
      { separator: true },
      { actionId: 'session.reconnect', label: '乙', disabled: true },
    ]);
    const entries = useMenuStore.getState().menu?.entries ?? [];
    expect(entries).toHaveLength(3);
    const second = entries[1];
    expect(second !== undefined && 'separator' in second).toBe(true);
    const third = entries[2];
    expect(third !== undefined && 'disabled' in third ? third.disabled : false).toBe(true);
  });

  it('shouldDispatchActionWithMenuContextWhenSelected', () => {
    const { openMenu, selectEntry } = useMenuStore.getState();
    openMenu(0, 0, [{ actionId: 'session.rename-tab', label: '重命名' }], { tabKey: 'tab-7' });
    selectEntry({ actionId: 'session.rename-tab', label: '重命名' });
    expect(useUiStore.getState().renamingTabKey).toBe('tab-7');
    expect(useMenuStore.getState().menu).toBeNull();
  });

  it('shouldCloseMenuWhenActionIsNotWired', () => {
    const { openMenu, selectEntry } = useMenuStore.getState();
    openMenu(0, 0, [{ actionId: 'help.about', label: '关于' }]);
    selectEntry({ actionId: 'help.about', label: '关于' });
    expect(useMenuStore.getState().menu).toBeNull();
  });
});
