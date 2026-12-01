// 菜单栏：六个一级菜单由动作注册表生成，二级子菜单悬停展开。
// Ref: TASK-0018 / FR-034、FR-038、DD-0001 4.2.2「菜单」、4.3.4
// Ref: TASK-0020 / FR-033（平台值来源与快捷键提示）
//
// 条目只引用动作标识，点选统一交给 `actions/invoke.ts`；可用性由注册表启用条件
// 与「是否已接线」共同决定，不可用项置灰但不隐藏。菜单在 WebView 内渲染。

import { useEffect, useMemo, useRef, useState } from 'react';
import type { JSX } from 'react';

import { invokeAction } from '../actions/invoke';
import { currentPlatform } from '../actions/key';
import { buildMenuModel, formatCombo } from '../actions/menu';
import type { MenuActionModel, MenuModel } from '../actions/menu';
import type { MenuId, SubmenuId } from '../actions/registry';
import { t } from '../locales';
import { PanelLayoutButtons } from './panels/PanelLayoutButtons';

interface MenuRowProps {
  readonly item: MenuActionModel;
  readonly onChoose: (actionId: string) => void;
}

/** 一条可点选的菜单项：勾选位、标题、快捷键提示。 */
function MenuRow({ item, onChoose }: MenuRowProps): JSX.Element {
  const first = item.combos[0];
  const hint = first === undefined ? '' : formatCombo(first);
  const checked = item.checked === true;
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={item.checked === null ? undefined : checked}
      className="menu-row"
      disabled={!item.available}
      onClick={() => {
        onChoose(item.actionId);
      }}
    >
      <span className="menu-check">{checked ? '✓' : ''}</span>
      <span className="menu-label">{t(item.titleKey)}</span>
      <span className="menu-hint">{hint}</span>
    </button>
  );
}

interface MenuDropProps {
  readonly model: MenuModel;
  readonly activeSubmenu: SubmenuId | null;
  readonly onHoverSubmenu: (submenu: SubmenuId | null) => void;
  readonly onChoose: (actionId: string) => void;
}

/** 一个一级菜单的下拉面板：直接条目在前，二级子菜单在后。 */
function MenuDrop({ model, activeSubmenu, onHoverSubmenu, onChoose }: MenuDropProps): JSX.Element {
  const hasBoth = model.direct.length > 0 && model.submenus.length > 0;
  return (
    <div
      className="menu-drop"
      role="menu"
      onMouseLeave={() => {
        onHoverSubmenu(null);
      }}
    >
      {model.direct.map((item) => (
        <MenuRow key={item.actionId} item={item} onChoose={onChoose} />
      ))}
      {hasBoth ? <div className="menu-sep" /> : null}
      {model.submenus.map((submenu) => {
        const expanded = activeSubmenu === submenu.submenu;
        return (
          <div
            className="menu-sub"
            key={submenu.submenu}
            onMouseEnter={() => {
              onHoverSubmenu(submenu.submenu);
            }}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={expanded}
              className={expanded ? 'menu-row expanded' : 'menu-row'}
            >
              <span className="menu-check" />
              <span className="menu-label">{t(submenu.titleKey)}</span>
              <span className="menu-hint">▸</span>
            </button>
            {expanded ? (
              <div className="menu-flyout" role="menu">
                {submenu.items.map((item) => (
                  <MenuRow key={item.actionId} item={item} onChoose={onChoose} />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function MenuBar(): JSX.Element {
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuId | null>(null);
  const barRef = useRef<HTMLElement | null>(null);

  // 每次打开都重建模型：勾选态与启用条件在打开时读一次，避免常驻订阅；
  // 平台值来自 `app_info`，到达后重新计算，快捷键提示随之本地化
  const platform = currentPlatform();
  const models = useMemo(() => buildMenuModel(platform), [openMenu, platform]);

  useEffect(() => {
    if (openMenu === null) {
      return;
    }
    const dismissOnPointer = (event: PointerEvent): void => {
      const bar = barRef.current;
      if (bar !== null && event.target instanceof Node && bar.contains(event.target)) {
        return;
      }
      setOpenMenu(null);
      setActiveSubmenu(null);
    };
    const dismissOnKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        setActiveSubmenu(null);
      }
    };
    const dismiss = (): void => {
      setOpenMenu(null);
      setActiveSubmenu(null);
    };
    window.addEventListener('pointerdown', dismissOnPointer, true);
    window.addEventListener('keydown', dismissOnKey, true);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('pointerdown', dismissOnPointer, true);
      window.removeEventListener('keydown', dismissOnKey, true);
      window.removeEventListener('blur', dismiss);
    };
  }, [openMenu]);

  const closeAll = (): void => {
    setOpenMenu(null);
    setActiveSubmenu(null);
  };

  const choose = (actionId: string): void => {
    closeAll();
    invokeAction(actionId);
  };

  return (
    <nav className="menubar" role="menubar" aria-label={t('app.name')} ref={barRef}>
      {models.map((model) => {
        const open = openMenu === model.menu;
        return (
          <div className="menubar-slot" key={model.menu}>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={open}
              className={open ? 'menubar-item open' : 'menubar-item'}
              onClick={() => {
                setOpenMenu(open ? null : model.menu);
                setActiveSubmenu(null);
              }}
              onMouseEnter={() => {
                if (openMenu !== null && !open) {
                  setOpenMenu(model.menu);
                  setActiveSubmenu(null);
                }
              }}
            >
              {t(model.titleKey)}
            </button>
            {open ? (
              <MenuDrop
                model={model}
                activeSubmenu={activeSubmenu}
                onHoverSubmenu={setActiveSubmenu}
                onChoose={choose}
              />
            ) : null}
          </div>
        );
      })}
      <PanelLayoutButtons />
    </nav>
  );
}
