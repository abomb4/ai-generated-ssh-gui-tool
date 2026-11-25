// 全局右键菜单宿主：整个应用只挂一处。
// Ref: TASK-0007 / FR-012
//
// 统一关闭时机：窗外按下、其它位置再次右键、Esc、窗口失焦、滚动与窗口尺寸变化。
// 菜单只渲染一份，因此不同区域的菜单不可能同时存在。

import { useEffect, useRef } from 'react';
import type { JSX } from 'react';

import { useMenuStore } from './menu';
import type { ContextMenuModel } from './menu';

/** 菜单与视口边缘的最小间距 */
const VIEWPORT_MARGIN = 8;
/** 估算条目高度：用于把菜单夹在视口内，不需要测量 DOM */
const ESTIMATED_ITEM_HEIGHT = 28;
const ESTIMATED_SEPARATOR_HEIGHT = 9;
const ESTIMATED_PADDING = 8;
const ESTIMATED_WIDTH = 240;

function clampPosition(menu: ContextMenuModel): { left: number; top: number } {
  let height = ESTIMATED_PADDING;
  for (const entry of menu.entries) {
    const isSeparator = 'separator' in entry;
    height += isSeparator ? ESTIMATED_SEPARATOR_HEIGHT : ESTIMATED_ITEM_HEIGHT;
  }
  const maxLeft = window.innerWidth - ESTIMATED_WIDTH - VIEWPORT_MARGIN;
  const maxTop = window.innerHeight - height - VIEWPORT_MARGIN;
  return {
    left: Math.max(VIEWPORT_MARGIN, Math.min(menu.x, maxLeft)),
    top: Math.max(VIEWPORT_MARGIN, Math.min(menu.y, maxTop)),
  };
}

export function ContextMenu(): JSX.Element | null {
  const menu = useMenuStore((state) => state.menu);
  const closeMenu = useMenuStore((state) => state.closeMenu);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (menu === null) {
      return;
    }
    const dismissOnPointer = (event: PointerEvent): void => {
      const root = rootRef.current;
      if (root !== null && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      closeMenu();
    };
    const dismiss = (): void => {
      closeMenu();
    };
    const dismissOnKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        closeMenu();
      }
    };
    window.addEventListener('pointerdown', dismissOnPointer, true);
    window.addEventListener('contextmenu', dismiss, true);
    window.addEventListener('keydown', dismissOnKey, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', dismissOnPointer, true);
      window.removeEventListener('contextmenu', dismiss, true);
      window.removeEventListener('keydown', dismissOnKey, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [menu, closeMenu]);

  if (menu === null) {
    return null;
  }

  const position = clampPosition(menu);
  return (
    <div className="ctx-menu" role="menu" ref={rootRef} style={position}>
      {menu.entries.map((entry, index) => {
        if ('separator' in entry) {
          return <div key={`sep-${index}`} className="ctx-sep" />;
        }
        return (
          <button
            key={`item-${index}-${entry.label}`}
            type="button"
            role="menuitem"
            className="ctx-item"
            disabled={entry.disabled === true}
            onClick={() => {
              closeMenu();
              entry.onSelect();
            }}
          >
            {entry.label}
          </button>
        );
      })}
    </div>
  );
}
