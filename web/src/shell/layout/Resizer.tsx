// 分隔条：拖动只改相邻两个比例。
// Ref: TASK-0007 / FR-013、DD-0001 4.3.2 操作 4「比例归一」
//
// 拖动期间的起点比例保存在 ref 里，每帧基于起点计算，避免累计误差。

import { useRef } from 'react';
import type { JSX, PointerEvent } from 'react';

import { useLayoutStore } from '../../stores/layout';
import { resizeAdjacent } from './tree';
import type { SplitDirection } from './tree';

/** 容器边长小于该值时不做换算，避免除零。 */
const MIN_EXTENT = 1;

interface DragState {
  readonly startPos: number;
  readonly extent: number;
  readonly ratios: readonly number[];
}

interface ResizerProps {
  readonly splitId: string;
  readonly direction: SplitDirection;
  /** 分隔条左侧（上方）子节点的序号 */
  readonly index: number;
  readonly ratios: readonly number[];
}

export function Resizer({ splitId, direction, index, ratios }: ResizerProps): JSX.Element {
  const setRatios = useLayoutStore((state) => state.setRatios);
  const dragRef = useRef<DragState | null>(null);

  const pointerPos = (event: PointerEvent<HTMLDivElement>): number => {
    return direction === 'row' ? event.clientX : event.clientY;
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    const parent = event.currentTarget.parentElement;
    if (parent === null) {
      return;
    }
    const rect = parent.getBoundingClientRect();
    const extent = direction === 'row' ? rect.width : rect.height;
    if (extent < MIN_EXTENT) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startPos: pointerPos(event), extent, ratios };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null) {
      return;
    }
    const delta = (pointerPos(event) - drag.startPos) / drag.extent;
    setRatios(splitId, resizeAdjacent(drag.ratios, index, delta));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragRef.current === null) {
      return;
    }
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div
      className={direction === 'row' ? 'resizer row' : 'resizer column'}
      role="separator"
      aria-orientation={direction === 'row' ? 'vertical' : 'horizontal'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  );
}
