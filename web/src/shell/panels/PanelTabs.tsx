// 面板页签条：视图切换、拖拽起手与页签右键。
// Ref: TASK-0024 / FR-035、FR-038、DD-0001 4.3.8「原型映射」（PanelHost + PanelTabs）
//
// 页签表从 `Panel` 拆出后，`Panel` 只管头部动作、内容容器与拖拽接收。
// 拖拽载荷只写视图标识；接收方按 `isViewId` 运行时收窄，不信任 DOM 值。

import type { DragEvent, JSX, MouseEvent } from 'react';

import type { ViewId } from '../../stores/panels';
import { viewIcon, viewTitle } from './views';

/** 面板拖拽携带的视图标识；只接受本应用写入的值。 */
export const VIEW_MIME = 'application/x-lithterm-view';

interface PanelTabsProps {
  /** 面板持有的视图，顺序即页签顺序 */
  readonly views: readonly ViewId[];
  /** 激活视图 */
  readonly active: ViewId | null;
  /** 切换视图 */
  readonly onActivate: (view: ViewId) => void;
  /** 页签右键；由调用方弹出参数化的移动与关闭菜单 */
  readonly onContextMenu: (event: MouseEvent<HTMLButtonElement>, view: ViewId) => void;
}

/**
 * 渲染一块面板的页签条。
 *
 * @param props 视图列表、激活视图、切换回调与右键回调
 * @returns 页签条节点；无视图时为空列表
 */
export function PanelTabs({
  views,
  active,
  onActivate,
  onContextMenu,
}: PanelTabsProps): JSX.Element {
  const startDrag = (event: DragEvent<HTMLButtonElement>, view: ViewId): void => {
    event.dataTransfer.setData(VIEW_MIME, view);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div className="panel-tabs" role="tablist">
      {views.map((view) => (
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
            onActivate(view);
          }}
          onContextMenu={(event) => {
            onContextMenu(event, view);
          }}
        >
          <span className="pv-icon">{viewIcon(view)}</span>
          <span>{viewTitle(view)}</span>
        </button>
      ))}
    </div>
  );
}
