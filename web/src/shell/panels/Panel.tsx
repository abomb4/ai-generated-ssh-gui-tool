// 单块面板：页签、头部菜单、拖拽接收与视图内容。
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「面板」与「头部四项操作分两类」
//
// 切换与显隐是注册表动作；移动与关闭视图是参数化操作，只出现在本组件的头部菜单里。
// 视图页签可拖到另一块面板完成迁移；隐藏非激活视图而非卸载，保留视图内部运行期状态。

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, JSX, RefObject } from 'react';

import { t } from '../../locales';
import { isViewId, PANEL_IDS, usePanelStore, VIEW_IDS } from '../../stores/panels';
import type { PanelId, ViewId } from '../../stores/panels';
import { PanelViewBody, viewIcon, viewTitle } from './views';

/** 面板拖拽携带的视图标识；只接受本应用写入的值。 */
const VIEW_MIME = 'application/x-lithterm-view';

/** 面板名称文案键；头部菜单的「移动到哪里」使用。 */
const PANEL_TITLE_KEYS: Readonly<Record<PanelId, string>> = {
  left: 'panel.moveToLeft',
  right: 'panel.moveToRight',
  bottom: 'panel.moveToBottom',
};

interface PanelMenuProps {
  readonly side: PanelId;
  readonly menuRef: RefObject<HTMLDivElement | null>;
  /** 执行任一操作后收起菜单 */
  readonly onClose: () => void;
}

/** 头部菜单：激活视图、迁移到其它面板、关闭当前视图与隐藏面板。 */
function PanelMenu({ side, menuRef, onClose }: PanelMenuProps): JSX.Element {
  const panel = usePanelStore((state) => state[side]);
  const activateView = usePanelStore((state) => state.activateView);
  const moveView = usePanelStore((state) => state.moveView);
  const addView = usePanelStore((state) => state.addView);
  const closeView = usePanelStore((state) => state.closeView);
  const hidePanel = usePanelStore((state) => state.hidePanel);
  const active = panel.active ?? panel.views[0] ?? null;
  const missingViews = VIEW_IDS.filter((view) => !panel.views.includes(view));

  return (
    <div className="panel-menu" role="menu" ref={menuRef}>
      <div className="panel-menu-head">{t('panel.heading')}</div>
      {panel.views.map((view) => (
        <button
          key={view}
          type="button"
          role="menuitemradio"
          aria-checked={view === active}
          className="panel-menu-row"
          onClick={() => {
            onClose();
            activateView(side, view);
          }}
        >
          <span className="panel-menu-check">{view === active ? '✓' : ''}</span>
          <span>{viewTitle(view)}</span>
        </button>
      ))}
      {missingViews.length > 0 ? (
        <>
          <div className="panel-menu-sep" />
          <div className="panel-menu-head">{t('panel.addView')}</div>
          {missingViews.map((view) => (
            <button
              key={view}
              type="button"
              role="menuitem"
              className="panel-menu-row"
              onClick={() => {
                onClose();
                addView(side, view);
              }}
            >
              <span className="panel-menu-check" />
              <span>{viewTitle(view)}</span>
            </button>
          ))}
        </>
      ) : null}
      <div className="panel-menu-sep" />
      {PANEL_IDS.filter((target) => target !== side).map((target) => (
        <button
          key={target}
          type="button"
          role="menuitem"
          className="panel-menu-row"
          disabled={active === null}
          onClick={() => {
            onClose();
            if (active !== null) {
              moveView(active, target);
            }
          }}
        >
          <span className="panel-menu-check" />
          <span>{t(PANEL_TITLE_KEYS[target])}</span>
        </button>
      ))}
      <div className="panel-menu-sep" />
      <button
        type="button"
        role="menuitem"
        className="panel-menu-row"
        disabled={active === null}
        onClick={() => {
          onClose();
          if (active !== null) {
            closeView(active);
          }
        }}
      >
        <span className="panel-menu-check" />
        <span>{t('panel.closeCurrent')}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="panel-menu-row"
        onClick={() => {
          onClose();
          hidePanel(side);
        }}
      >
        <span className="panel-menu-check" />
        <span>{t('panel.hide')}</span>
      </button>
    </div>
  );
}

/**
 * 渲染一块面板；无可见性或无视图时返回 `null`。
 *
 * @param props 面板标识
 * @returns 面板节点
 */
export function Panel({ side }: { readonly side: PanelId }): JSX.Element | null {
  const panel = usePanelStore((state) => state[side]);
  const activateView = usePanelStore((state) => state.activateView);
  const moveView = usePanelStore((state) => state.moveView);
  const hidePanel = usePanelStore((state) => state.hidePanel);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const dismissOnPointer = (event: PointerEvent): void => {
      const menu = menuRef.current;
      if (menu !== null && event.target instanceof Node && menu.contains(event.target)) {
        return;
      }
      setMenuOpen(false);
    };
    const dismissOnKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', dismissOnPointer, true);
    window.addEventListener('keydown', dismissOnKey, true);
    return () => {
      window.removeEventListener('pointerdown', dismissOnPointer, true);
      window.removeEventListener('keydown', dismissOnKey, true);
    };
  }, [menuOpen]);

  if (!panel.visible) {
    return null;
  }

  const active = panel.active ?? panel.views[0] ?? null;
  const sizeStyle: CSSProperties = side === 'bottom' ? { height: panel.size } : { width: panel.size };
  const className = dropActive ? `panel panel-${side} drop-active` : `panel panel-${side}`;

  const startDrag = (event: DragEvent<HTMLButtonElement>, view: ViewId): void => {
    event.dataTransfer.setData(VIEW_MIME, view);
    event.dataTransfer.effectAllowed = 'move';
  };

  const acceptDrop = (event: DragEvent<HTMLElement>): void => {
    if (!event.dataTransfer.types.includes(VIEW_MIME)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropActive(true);
  };

  const dropView = (event: DragEvent<HTMLElement>): void => {
    const raw = event.dataTransfer.getData(VIEW_MIME);
    setDropActive(false);
    if (!isViewId(raw)) {
      return;
    }
    event.preventDefault();
    moveView(raw, side);
  };

  return (
    <aside
      className={className}
      style={sizeStyle}
      data-focus-area="panel"
      onDragOver={acceptDrop}
      onDragLeave={() => {
        setDropActive(false);
      }}
      onDrop={dropView}
    >
      <header className="panel-head">
        <div className="panel-tabs" role="tablist">
          {panel.views.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={view === active}
              className={view === active ? 'pv-tab active' : 'pv-tab'}
              draggable
              onDragStart={(event) => {
                startDrag(event, view);
              }}
              onClick={() => {
                activateView(side, view);
              }}
            >
              <span className="pv-icon">{viewIcon(view)}</span>
              <span>{viewTitle(view)}</span>
            </button>
          ))}
        </div>
        <div className="panel-acts">
          <button
            type="button"
            className="icon-btn"
            title={t('panel.menu')}
            onClick={() => {
              setMenuOpen(!menuOpen);
            }}
          >
            ⋯
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t('panel.hide')}
            onClick={() => {
              hidePanel(side);
            }}
          >
            ▾
          </button>
        </div>
      </header>
      <div className="panel-body">
        {panel.views.length === 0 ? (
          <div className="panel-empty">
            <p className="panel-empty-title">{t('panel.empty')}</p>
            <p className="panel-empty-hint">{t('panel.emptyHint')}</p>
          </div>
        ) : (
          panel.views.map((view) => (
            <div key={view} className={view === active ? 'panel-view' : 'panel-view hidden'}>
              <PanelViewBody view={view} />
            </div>
          ))
        )}
      </div>
      {menuOpen ? (
        <PanelMenu
          side={side}
          menuRef={menuRef}
          onClose={() => {
            setMenuOpen(false);
          }}
        />
      ) : null}
    </aside>
  );
}
