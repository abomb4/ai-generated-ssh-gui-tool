// 工具栏容器：命令发送栏与快捷命令栏两行，可隐藏、可排序、可锁定、可停靠。
// Ref: TASK-0028 / FR-026、DD-0001 4.3.5「工具栏」
//
// 两行的显示、顺序、锁定与停靠都在 `usePanelStore` 里，只按运行期记忆。
// 右键菜单直接取注册表 `view › toolbar` 子菜单，与菜单栏同源；
// 解锁后拖标题互换上下顺序，锁定后标题不可拖。
//
// 两行始终挂载、只用 CSS 隐藏：停靠切换与逐行显隐不重建输入框，
// 草稿、范围选择与快捷命令列表不会因为布局变化丢失。

import type { DragEvent, JSX, MouseEvent } from 'react';

import { submenuItems } from '../actions/menu';
import { t } from '../locales';
import { isToolbarId, usePanelStore } from '../stores/panels';
import type { ToolbarId } from '../stores/panels';
import type { MenuEntry } from './menu/menu';
import { useMenuStore } from './menu/menu';
import { QuickBar } from './QuickBar';
import { SendBar } from './SendBar';

/** 工具栏拖拽携带的栏目标识；只接受本应用写入的值。 */
const TOOLBAR_MIME = 'application/x-lithterm-toolbar';

/**
 * 两条工具栏是否至少显示一条。
 *
 * @param visible 每行的显示状态
 * @returns 任一行显示时为 `true`
 */
function anyToolbarVisible(visible: Readonly<Record<ToolbarId, boolean>>): boolean {
  return visible.send || visible.quick;
}

/**
 * 工具栏右键菜单：由注册表的 `view › toolbar` 子菜单派生。
 *
 * @returns 与「视图 › 工具栏」同源的条目；组与组之间保留分隔线
 */
function toolbarMenuEntries(): MenuEntry[] {
  const entries: MenuEntry[] = [];
  let currentGroup = '';
  for (const item of submenuItems('toolbar')) {
    const group = item.actionId.split('.')[1] ?? '';
    if (currentGroup !== '' && group !== currentGroup) {
      entries.push({ separator: true });
    }
    currentGroup = group;
    entries.push({
      actionId: item.actionId,
      label: t(item.titleKey),
      checked: item.checked,
      disabled: !item.available,
    });
  }
  return entries;
}

/**
 * 渲染工具栏：按顺序渲染两行，逐行用 CSS 隐藏，两行都隐藏时整块不占高度。
 *
 * @returns 工具栏节点；组件常驻，隐藏时由 `toolbar-host--empty` 收缩为零高
 */
export function ToolbarHost(): JSX.Element {
  const toolbar = usePanelStore((state) => state.toolbar);
  const reorderToolbars = usePanelStore((state) => state.reorderToolbars);
  const openMenu = useMenuStore((state) => state.openMenu);
  const anyVisible = anyToolbarVisible(toolbar.visible);

  const openToolbarMenu = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target;
    if (target instanceof Element && target.closest('textarea, input') !== null) {
      return;
    }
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
      className={`toolbar-host toolbar-host--${toolbar.dock}${anyVisible ? '' : ' toolbar-host--empty'}`}
      data-dock={toolbar.dock}
      data-focus-area="toolbar"
      onContextMenu={openToolbarMenu}
    >
      {toolbar.order.map((id) => (
        <div
          key={id}
          className={toolbar.visible[id] ? 'toolbar-row' : 'toolbar-row toolbar-row--hidden'}
          onDragOver={(event) => {
            if (!toolbar.visible[id]) {
              return;
            }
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
            <span className="toolbar-title-text">{t(`action.view.toolbar-${id}`)}</span>
          </span>
          {id === 'send' ? <SendBar dock={toolbar.dock} /> : <QuickBar />}
        </div>
      ))}
    </div>
  );
}
