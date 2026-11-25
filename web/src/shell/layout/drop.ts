// 拖拽落点计算：内缘 22% 命中区与标签条插入序号。
// Ref: TASK-0007 / FR-013、DD-0001 4.3.2 操作 6「拖拽落点」
//
// 纯函数，输入是元素矩形与指针坐标，不读 DOM；拖拽期间只据此画预览。

import type { DropSide } from './tree';

/** 内缘命中区占分屏边长的比例（DD-0001 4.3.2 操作 6）。 */
export const EDGE_RATIO = 0.22;

/** 标签拖拽使用的 `dataTransfer` 类型。 */
export const TAB_DRAG_TYPE = 'application/x-lithterm-tab';

/** 命中计算需要的矩形，取自 `getBoundingClientRect`。 */
export interface RectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * 计算落点方向。
 *
 * 指针在矩形外返回 null；落在内缘 22% 返回对应方向，其余为合并到标签条。
 * 两个方向同时命中（角落）时取更靠近的那条边。
 */
export function hitSide(rect: RectLike, x: number, y: number): DropSide | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const relativeX = (x - rect.left) / rect.width;
  const relativeY = (y - rect.top) / rect.height;
  if (relativeX < 0 || relativeX > 1 || relativeY < 0 || relativeY > 1) {
    return null;
  }

  const distances: ReadonlyArray<{ readonly side: Exclude<DropSide, 'center'>; readonly value: number }> = [
    { side: 'left', value: relativeX },
    { side: 'right', value: 1 - relativeX },
    { side: 'up', value: relativeY },
    { side: 'down', value: 1 - relativeY },
  ];

  let nearest: { readonly side: Exclude<DropSide, 'center'>; readonly value: number } | null = null;
  for (const candidate of distances) {
    if (candidate.value > EDGE_RATIO) {
      continue;
    }
    if (nearest === null || candidate.value < nearest.value) {
      nearest = candidate;
    }
  }
  return nearest === null ? 'center' : nearest.side;
}

/**
 * 按标签中线计算插入序号：命中中线左侧即插在它前面。
 *
 * `mids` 为各标签中线相对视口的横坐标，按从左到右排列。
 */
export function insertionIndex(mids: readonly number[], x: number): number {
  let index = 0;
  for (const mid of mids) {
    if (x > mid) {
      index += 1;
    }
  }
  return index;
}
