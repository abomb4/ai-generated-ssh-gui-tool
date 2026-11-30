// 工作台布局：左面板、中央窗格区与底部面板、右面板。
// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「默认布局」
//
// 三块面板都由同一组件渲染，视图归属与尺寸来自 `usePanelStore`；
// 面板隐藏时不渲染拖拽条，中央窗格区自动占满剩余空间。

import type { JSX } from 'react';

import { usePanelStore } from '../../stores/panels';
import { LayoutView } from '../layout/LayoutView';
import { Panel } from './Panel';
import { PanelResizer } from './PanelResizer';

export function PanelHost(): JSX.Element {
  const leftVisible = usePanelStore((state) => state.left.visible);
  const rightVisible = usePanelStore((state) => state.right.visible);
  const bottomVisible = usePanelStore((state) => state.bottom.visible);

  return (
    <div className="workbench">
      <Panel side="left" />
      {leftVisible ? <PanelResizer side="left" /> : null}
      <div className="center">
        <LayoutView />
        {bottomVisible ? <PanelResizer side="bottom" /> : null}
        <Panel side="bottom" />
      </div>
      {rightVisible ? <PanelResizer side="right" /> : null}
      <Panel side="right" />
    </div>
  );
}
