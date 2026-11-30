// 面板尺寸拖拽：左右改宽度、底部改高度，松手即结束。
// Ref: TASK-0023 / FR-035、TP-037、DD-0001 4.3.5「面板」
//
// 尺寸夹取在状态切片里完成；本组件只把指针位置折算成期望尺寸。
// 指针事件挂在 window 上，拖动过程中移出拖拽条也不会丢失。

import { useEffect, useRef, useState } from 'react';
import type { JSX, PointerEvent as ReactPointerEvent } from 'react';

import { usePanelStore } from '../../stores/panels';
import type { PanelId } from '../../stores/panels';

interface PanelResizerProps {
  readonly side: PanelId;
}

/** 指针拖动期间的父容器矩形，用于折算尺寸。 */
type ParentRect = Pick<DOMRect, 'left' | 'right' | 'bottom'>;

/** 按方向把指针位置折算成尺寸。 */
function sizeFromPointer(rect: ParentRect, side: PanelId, event: PointerEvent): number {
  if (side === 'left') {
    return event.clientX - rect.left;
  }
  if (side === 'right') {
    return rect.right - event.clientX;
  }
  return rect.bottom - event.clientY;
}

/**
 * 渲染一块面板的尺寸拖拽条。
 *
 * @param props 面板标识
 * @returns 拖拽条节点
 */
export function PanelResizer({ side }: PanelResizerProps): JSX.Element {
  const setSize = usePanelStore((state) => state.setSize);
  const [dragging, setDragging] = useState(false);
  const rectRef = useRef<ParentRect | null>(null);

  useEffect(() => {
    if (!dragging) {
      return;
    }
    const rect = rectRef.current;
    if (rect === null) {
      return;
    }
    const move = (event: PointerEvent): void => {
      setSize(side, sizeFromPointer(rect, side, event));
    };
    const stop = (): void => {
      setDragging(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
  }, [dragging, side, setSize]);

  const start = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const parent = event.currentTarget.parentElement;
    if (parent === null) {
      return;
    }
    const bounds = parent.getBoundingClientRect();
    rectRef.current = { left: bounds.left, right: bounds.right, bottom: bounds.bottom };
    setDragging(true);
    event.preventDefault();
  };

  const className = dragging
    ? `panel-resizer panel-resizer-${side} dragging`
    : `panel-resizer panel-resizer-${side}`;
  const orientation = side === 'bottom' ? 'horizontal' : 'vertical';

  return (
    <div
      className={className}
      role="separator"
      aria-orientation={orientation}
      onPointerDown={start}
    />
  );
}
