// @vitest-environment jsdom
// Ref: TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6（宿主容器上的原生拖拽接线）
//
// 只验证接线：`.slot-body` 收到原生 dragover / drop 后是否按落点调用 `dropTab`。
// 终端由 portal 注入，用例不渲染 `TerminalLayer`，也不加载 xterm。

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { useLayoutStore } from '../../stores/layout';
import { useSessionsStore } from '../../stores/sessions';
import type { SessionTab } from '../../stores/sessions';
import { TAB_DRAG_TYPE } from './drop';
import { TerminalHosts } from './hosts';
import { SlotView } from './SlotView';
import type { DropSide, GroupNode } from './tree';

/** 用例固定的标签键与分屏标识。 */
const TAB_KEY = 'tab-1';
const GROUP_ID = 'group-1';

/** 分屏矩形与指针位置：宽 200 时 x=195 落在右侧 22% 内。 */
const SLOT_WIDTH = 200;
const SLOT_HEIGHT = 100;
const RIGHT_EDGE_X = 195;
const MIDDLE_Y = 50;

/** 接线只读 `types` 与 `getData`，另需可写的 `dropEffect`；不依赖 jsdom 的 DataTransfer。 */
interface TransferStub {
  readonly types: readonly string[];
  readonly getData: (format: string) => string;
  dropEffect: string;
}

type DropTabHandler = (
  tabKey: string,
  groupId: string,
  side: DropSide,
  index: number,
) => void;

const group: GroupNode = {
  kind: 'group',
  id: GROUP_ID,
  tabs: [TAB_KEY],
  activeTab: TAB_KEY,
};

let dropTabSpy: Mock<DropTabHandler>;
let container: HTMLDivElement | null = null;
let root: Root | null = null;

function sessionTab(): SessionTab {
  return {
    key: TAB_KEY,
    connId: 'conn-1',
    title: 'server1',
    ordinal: 1,
    sessionId: 'session-1',
    reconnectTick: 0,
    phase: 'ready',
    exit: null,
    notice: null,
    algoRisk: [],
    suspect: false,
  };
}

function transferOf(tabKey: string): TransferStub {
  return {
    types: [TAB_DRAG_TYPE],
    getData: (format) => {
      if (format === TAB_DRAG_TYPE) {
        return tabKey;
      }
      return '';
    },
    dropEffect: 'none',
  };
}

/** 派发原生拖拽事件；返回是否被处理器 `preventDefault`。 */
function dispatchDrag(
  target: Element,
  type: string,
  transfer: TransferStub,
  x: number,
  y: number,
): boolean {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

function renderSlot(): HTMLDivElement {
  const hostContainer = document.createElement('div');
  document.body.appendChild(hostContainer);
  container = hostContainer;
  const hosts = new TerminalHosts();
  const mounted = createRoot(hostContainer);
  root = mounted;
  act(() => {
    mounted.render(createElement(SlotView, { group, focused: true, hosts }));
  });
  const body = hostContainer.querySelector('.slot-body');
  if (!(body instanceof HTMLDivElement)) {
    throw new Error('未渲染 slot-body');
  }
  // jsdom 不做布局，矩形按用例固定
  body.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, SLOT_WIDTH, SLOT_HEIGHT);
  return body;
}

describe('分屏拖拽接线', () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    useSessionsStore.setState({ tabs: [sessionTab()], activeKey: TAB_KEY, pending: new Map() });
    dropTabSpy = vi.fn<DropTabHandler>();
    useLayoutStore.setState({
      root: group,
      focusGroupId: GROUP_ID,
      activity: new Set<string>(),
      dropTab: dropTabSpy,
    });
  });

  afterEach(() => {
    if (root !== null) {
      act(() => {
        root?.unmount();
      });
    }
    root = null;
    if (container !== null) {
      container.remove();
    }
    container = null;
  });

  it('shouldCallDropTabWithRightSideWhenDroppingAtRightEdge', () => {
    const body = renderSlot();
    const transfer = transferOf(TAB_KEY);

    const dragOverPrevented = dispatchDrag(body, 'dragover', transfer, RIGHT_EDGE_X, MIDDLE_Y);
    expect(dragOverPrevented).toBe(true);
    expect(body.querySelector('.drop-preview.right')).not.toBeNull();

    const dropPrevented = dispatchDrag(body, 'drop', transfer, RIGHT_EDGE_X, MIDDLE_Y);
    expect(dropPrevented).toBe(true);
    expect(dropTabSpy).toHaveBeenCalledWith(TAB_KEY, GROUP_ID, 'right', 1);
  });

  it('shouldClearPreviewWhenDragLeavesSlot', () => {
    const body = renderSlot();
    dispatchDrag(body, 'dragover', transferOf(TAB_KEY), RIGHT_EDGE_X, MIDDLE_Y);
    expect(body.querySelector('.drop-preview')).not.toBeNull();

    dispatchDrag(body, 'dragleave', transferOf(TAB_KEY), RIGHT_EDGE_X, MIDDLE_Y);
    expect(body.querySelector('.drop-preview')).toBeNull();
  });

  it('shouldClearPreviewWhenDroppingWithoutTabData', () => {
    const body = renderSlot();
    dispatchDrag(body, 'dragover', transferOf(TAB_KEY), RIGHT_EDGE_X, MIDDLE_Y);
    expect(body.querySelector('.drop-preview')).not.toBeNull();

    const dropPrevented = dispatchDrag(body, 'drop', transferOf(''), RIGHT_EDGE_X, MIDDLE_Y);
    expect(dropPrevented).toBe(true);
    expect(body.querySelector('.drop-preview')).toBeNull();
    expect(dropTabSpy).not.toHaveBeenCalled();
  });
});
