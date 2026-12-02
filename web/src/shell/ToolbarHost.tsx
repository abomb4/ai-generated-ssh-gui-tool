// 工具栏容器：命令发送栏与快捷命令栏两行，可隐藏、可排序、可锁定、可停靠。
// Ref: TASK-0028 / FR-026、DD-0001 4.3.5「工具栏」
//
// 两行的显示、顺序、锁定与停靠都在 `usePanelStore` 里，只按运行期记忆。
// 右键菜单与「视图 › 工具栏」共用注册表动作，因此隐藏后能从菜单恢复；
// 解锁后拖标题互换上下顺序，锁定后标题不可拖。

import type { DragEvent, JSX, MouseEvent } from 'react';

import { t } from '../locales';
import { isToolbarId, usePanelStore } from '../stores/panels';
import type { ToolbarId } from '../stores/panels';
import type { MenuEntry } from './menu/menu';
import { useMenuStore } from './menu/menu';
import { QuickBar } from './QuickBar';
import { SendBar } from './SendBar';

/** 工具栏拖拽携带的栏目标识；只接受本应用写入的值。 */
const TOOLBAR_MIME = 'application/x-lithterm-toolbar';

/** 每条栏目的标题文案键。 */
const TITLE_KEYS: Readonly<Record<ToolbarId, string>> = {
  send: 'action.view.toolbar-send',
  quick: 'action.view.toolbar-quick',
};

/**
 * 工具栏右键菜单的条目；勾选态读当前状态，点选仍走动作分发。
 *
 * @returns 显示勾选、锁定与停靠三组条目
 */
function toolbarMenuEntries(): MenuEntry[] {
  const toolbar = usePanelStore.getState().toolbar;
  const anyVisible = toolbar.visible.send || toolbar.visible.quick;
  return [
    {
      actionId: 'view.toolbar-send',
      label: t(TITLE_KEYS.send),
      checked: toolbar.visible.send,
    },
    {
      actionId: 'view.toolbar-quick',
      label: t(TITLE_KEYS.quick),
      checked: toolbar.visible.quick,
    },
    { separator: true },
    {
      actionId: 'view.toolbar-lock',
      label: t('action.view.toolbar-lock'),
      checked: toolbar.locked,
      disabled: !anyVisible,
    },
    { separator: true },
    {
      actionId: 'view.dock-top',
      label: t('action.view.dock-top'),
      checked: toolbar.dock === 'top',
      disabled: !anyVisible,
    },
    {
      actionId: 'view.dock-bottom',
      label: t('action.view.dock-bottom'),
      checked: toolbar.dock === 'bottom',
      disabled: !anyVisible,
    },
  ];
}

/**
 * 渲染工具栏：按顺序与显隐渲染两行，两行都隐藏时整块不占高度。
 *
 * @returns 工具栏节点；两行都隐藏时为 `null`
 */
export function ToolbarHost(): JSX.Element | null {
  const toolbar = usePanelStore((state) => state.toolbar);
  const reorderToolbars = usePanelStore((state) => state.reorderToolbars);
  const openMenu = useMenuStore((state) => state.openMenu);
  const rows = toolbar.order.filter((id) => toolbar.visible[id]);

  if (rows.length === 0) {
    return null;
  }

  const openToolbarMenu = (event: MouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    openMenu(event.clientX, event.clientY, toolbarMenuEntries());
  };

  const startDrag = (event: DragEvent<HTMLSpanElement>, id: ToolbarId): void => {
    event.dataTransfer.setData(TOOLBAR_MIME, id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const dropOn = (event: DragEvent<HTMLDivElement>, target: ToolbarId): void => {
    event.preventDefault();
    const from = event.dataTransfer.getData(TOOLBAR_MIME);
    if (!isToolbarId(from)) {
      return;
    }
    reorderToolbars(from, target);
  };

  return (
    <div
      className={`toolbar-host toolbar-host--${toolbar.dock}`}
      data-dock={toolbar.dock}
      data-focus-area="toolbar"
      onContextMenu={openToolbarMenu}
    >
      {rows.map((id) => (
        <div
          key={id}
          className="toolbar-row"
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(event) => dropOn(event, id)}
        >
          <span
            className={toolbar.locked ? 'toolbar-title' : 'toolbar-title toolbar-title--draggable'}
            draggable={!toolbar.locked}
            title={t(toolbar.locked ? 'toolbar.lockedHint' : 'toolbar.dragHint')}
            onDragStart={(event) => startDrag(event, id)}
          >
            {toolbar.locked ? null : <span className="toolbar-grip">≡</span>}
            <span className="toolbar-title-text">{t(TITLE_KEYS[id])}</span>
          </span>
          {id === 'send' ? <SendBar dock={toolbar.dock} /> : <QuickBar />}
        </div>
      ))}
    </div>
  );
}
