// Ref: TASK-0007 / FR-012「右键菜单全局唯一」
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useMenuStore } from './menu';

function reset(): void {
  useMenuStore.setState({ menu: null });
}

describe('全局右键菜单', () => {
  beforeEach(reset);

  it('shouldReplaceExistingMenuWhenOpenedAgain', () => {
    const { openMenu } = useMenuStore.getState();
    openMenu(10, 20, [{ label: '甲', onSelect: vi.fn() }]);
    openMenu(30, 40, [{ label: '乙', onSelect: vi.fn() }]);
    const menu = useMenuStore.getState().menu;
    expect(menu?.x).toBe(30);
    expect(menu?.y).toBe(40);
    expect(menu?.entries).toHaveLength(1);
    const entry = menu?.entries[0];
    expect(entry !== undefined && 'label' in entry ? entry.label : '').toBe('乙');
  });

  it('shouldCloseMenu', () => {
    const { openMenu, closeMenu } = useMenuStore.getState();
    openMenu(0, 0, [{ label: '甲', onSelect: vi.fn() }]);
    closeMenu();
    expect(useMenuStore.getState().menu).toBeNull();
  });

  it('shouldKeepSeparatorEntries', () => {
    const { openMenu } = useMenuStore.getState();
    openMenu(1, 2, [
      { label: '甲', onSelect: vi.fn() },
      { separator: true },
      { label: '乙', onSelect: vi.fn(), disabled: true },
    ]);
    const entries = useMenuStore.getState().menu?.entries ?? [];
    expect(entries).toHaveLength(3);
    const second = entries[1];
    expect(second !== undefined && 'separator' in second).toBe(true);
    const third = entries[2];
    expect(third !== undefined && 'disabled' in third ? third.disabled : false).toBe(true);
  });
});
