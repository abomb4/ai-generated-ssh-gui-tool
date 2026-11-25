// Ref: TASK-0007 / FR-013、DD-0001 4.3.2 操作 6「拖拽落点」
import { describe, expect, it } from 'vitest';

import { EDGE_RATIO, hitSide, insertionIndex } from './drop';

const RECT = { left: 100, top: 50, width: 400, height: 200 };

describe('拖拽落点', () => {
  it('shouldReturnLeftWhenPointerInsideLeftEdge', () => {
    expect(hitSide(RECT, 100, 150)).toBe('left');
  });

  it('shouldReturnRightWhenPointerInsideRightEdge', () => {
    expect(hitSide(RECT, 490, 150)).toBe('right');
  });

  it('shouldReturnUpWhenPointerInsideTopEdge', () => {
    expect(hitSide(RECT, 300, 50)).toBe('up');
  });

  it('shouldReturnDownWhenPointerInsideBottomEdge', () => {
    expect(hitSide(RECT, 300, 249)).toBe('down');
  });

  it('shouldReturnCenterWhenPointerBeyondEdgeBand', () => {
    expect(hitSide(RECT, 300, 150)).toBe('center');
  });

  it('shouldReturnNullWhenPointerOutsideRect', () => {
    expect(hitSide(RECT, 0, 0)).toBeNull();
    expect(hitSide(RECT, 700, 150)).toBeNull();
  });

  it('shouldReturnNullWhenRectHasNoSize', () => {
    expect(hitSide({ left: 0, top: 0, width: 0, height: 0 }, 0, 0)).toBeNull();
  });

  it('shouldPickNearestEdgeAtCorner', () => {
    const x = RECT.left + RECT.width * (EDGE_RATIO / 2);
    const y = RECT.top + RECT.height * EDGE_RATIO * 0.9;
    expect(hitSide(RECT, x, y)).toBe('left');
  });
});

describe('标签条插入序号', () => {
  const MIDS = [150, 250, 350];

  it('shouldInsertFirstWhenPointerLeftOfAllMids', () => {
    expect(insertionIndex(MIDS, 100)).toBe(0);
  });

  it('shouldInsertAfterHitMid', () => {
    expect(insertionIndex(MIDS, 260)).toBe(2);
  });

  it('shouldInsertLastWhenPointerRightOfAllMids', () => {
    expect(insertionIndex(MIDS, 500)).toBe(3);
  });

  it('shouldInsertFirstWhenNoTabs', () => {
    expect(insertionIndex([], 120)).toBe(0);
  });
});
