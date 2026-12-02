// 分屏：一条标签条 + 终端区，内缘 22% 为切分区。
// Ref: TASK-0007 / FR-013、DD-0001 4.3.1「组件树」、4.3.2「拖拽落点」
// Ref: TASK-0021 / FR-013、DD-0001 4.3.5「焦点归属」（点击终端即聚焦本分屏）
// Ref: TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6（拖拽落点改为宿主容器原生捕获）
//
// 终端视图由 `TerminalLayer` 通过 portal 渲染进宿主容器，本组件只负责把宿主
// 挂到当前分屏的 DOM 上；拖拽期间只画预览，不改布局树。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, JSX } from 'react';

import { t } from '../../locales';
import { usePrefsStore } from '../../stores/prefs';
import { useLayoutStore } from '../../stores/layout';
import { useSessionsStore } from '../../stores/sessions';
import type { SessionTab } from '../../stores/sessions';
import { EDGE_RATIO, hitSide, TAB_DRAG_TYPE } from './drop';
import { countGroups, findGroup } from './tree';
import type { DropSide, GroupNode } from './tree';
import { TabStrip } from './TabStrip';
import type { TerminalHosts } from './hosts';

/** 偏好缺失时的关闭叉默认值，与 `ui.show_tab_close` 出厂值一致。 */
const DEFAULT_SHOW_CLOSE = true;

interface SlotViewProps {
  readonly group: GroupNode;
  readonly focused: boolean;
  readonly hosts: TerminalHosts;
}

/** 预览框位置：边缘取 22% 条带，中间覆盖整块。 */
function previewStyle(side: DropSide): CSSProperties {
  const edge = `${EDGE_RATIO * 100}%`;
  if (side === 'left') {
    return { left: 0, top: 0, bottom: 0, width: edge };
  }
  if (side === 'right') {
    return { right: 0, top: 0, bottom: 0, width: edge };
  }
  if (side === 'up') {
    return { left: 0, top: 0, right: 0, height: edge };
  }
  if (side === 'down') {
    return { left: 0, bottom: 0, right: 0, height: edge };
  }
  return { left: 0, top: 0, right: 0, bottom: 0 };
}

function isSessionTab(tab: SessionTab | undefined): tab is SessionTab {
  return tab !== undefined;
}

export function SlotView({ group, focused, hosts }: SlotViewProps): JSX.Element {
  const sessions = useSessionsStore((state) => state.tabs);
  const activity = useLayoutStore((state) => state.activity);
  const focus = useLayoutStore((state) => state.focus);
  const dropTab = useLayoutStore((state) => state.dropTab);
  const showClose = usePrefsStore(
    (state) => state.snapshot?.effective.show_tab_close ?? DEFAULT_SHOW_CLOSE,
  );
  const groupCount = useLayoutStore((state) => countGroups(state.root));
  const [preview, setPreview] = useState<DropSide | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // 终端由 portal 挂进宿主容器：DOM 上虽在 slot-body 内，但合成事件的派发按
  // portal 的 fiber 归属走，section 上的合成 onMouseDown 收不到终端内的点击。
  // 因此改用原生捕获监听，既不依赖合成事件路径，也保证聚焦先于终端自身的
  // mousedown 处理；副作用只有把激活标签设为全局激活并清除其未读标记。
  useEffect(() => {
    const node = bodyRef.current;
    if (node === null) {
      return;
    }
    const handleMouseDown = (): void => {
      const layout = useLayoutStore.getState();
      const current = findGroup(layout.root, group.id);
      if (current === null) {
        return;
      }
      const activeTab = current.activeTab;
      if (activeTab === null) {
        layout.focus(group.id);
        return;
      }
      const alreadyFocused = layout.focusGroupId === group.id;
      const alreadyActive = useSessionsStore.getState().activeKey === activeTab;
      const hasActivity = layout.activity.has(activeTab);
      if (alreadyFocused && alreadyActive && !hasActivity) {
        return;
      }
      layout.activateTab(group.id, activeTab);
    };
    node.addEventListener('mousedown', handleMouseDown, true);
    return () => {
      node.removeEventListener('mousedown', handleMouseDown, true);
    };
  }, [group.id]);

  const tabs = useMemo(() => {
    const byKey = new Map(sessions.map((tab) => [tab.key, tab]));
    return group.tabs.map((key) => byKey.get(key)).filter(isSessionTab);
  }, [group.tabs, sessions]);

  // 同一份回调挂在所有标签容器上：容器把宿主容器收为自己的子节点，
  // 标签换分屏时只是 appendChild 换个父节点，终端实例不会卸载。
  const attachHost = useCallback(
    (node: HTMLDivElement | null): void => {
      if (node === null) {
        return;
      }
      const tabKey = node.dataset['tabKey'];
      if (tabKey === undefined) {
        return;
      }
      const host = hosts.acquire(tabKey);
      if (host.parentElement !== node) {
        node.appendChild(host);
      }
    },
    [hosts],
  );

  // 终端由 portal 挂进分屏，宿主节点及其内部不是 React 创建的 DOM；以它们为目标的
  // dragover / drop 不会进入 React 的委托派发，所以拖拽一律挂在宿主容器上用原生
  // 捕获监听，先于终端自身的处理拿到事件（TASK-0025 / FR-013、DD-0001 4.3.2
  // 「布局树」操作 6）。
  const tabCount = tabs.length;
  useEffect(() => {
    const node = bodyRef.current;
    if (node === null) {
      return;
    }
    const handleDragOver = (event: DragEvent): void => {
      const transfer = event.dataTransfer;
      if (transfer === null || !transfer.types.includes(TAB_DRAG_TYPE)) {
        return;
      }
      event.preventDefault();
      transfer.dropEffect = 'move';
      const side = hitSide(node.getBoundingClientRect(), event.clientX, event.clientY);
      // 空分屏没有内容可切分，统一按并入处理
      setPreview(tabCount === 0 ? 'center' : (side ?? 'center'));
    };
    const handleDragLeave = (event: DragEvent): void => {
      const next = event.relatedTarget;
      if (next instanceof Node && node.contains(next)) {
        return;
      }
      setPreview(null);
    };
    const handleDrop = (event: DragEvent): void => {
      // 预览先清：取不到标签数据时也不能让上一次 dragover 画的预览残留
      event.preventDefault();
      setPreview(null);
      const tabKey = event.dataTransfer?.getData(TAB_DRAG_TYPE) ?? '';
      if (tabKey === '') {
        return;
      }
      const side = hitSide(node.getBoundingClientRect(), event.clientX, event.clientY);
      const effective: DropSide = tabCount === 0 ? 'center' : (side ?? 'center');
      dropTab(tabKey, group.id, effective, tabCount);
    };
    node.addEventListener('dragover', handleDragOver, true);
    node.addEventListener('dragleave', handleDragLeave, true);
    node.addEventListener('drop', handleDrop, true);
    return () => {
      node.removeEventListener('dragover', handleDragOver, true);
      node.removeEventListener('dragleave', handleDragLeave, true);
      node.removeEventListener('drop', handleDrop, true);
    };
  }, [dropTab, group.id, tabCount]);

  return (
    <section
      className={focused ? 'layout-slot focused' : 'layout-slot'}
      onMouseDown={() => {
        focus(group.id);
      }}
    >
      <TabStrip
        groupId={group.id}
        tabs={tabs}
        activeKey={group.activeTab}
        activity={activity}
        showClose={showClose}
        canCloseGroup={groupCount > 1}
      />
      <div className="slot-body" ref={bodyRef}>
        {tabs.map((tab) => (
          <div
            key={tab.key}
            data-tab-key={tab.key}
            className={tab.key === group.activeTab ? 'tab-pane active' : 'tab-pane'}
            ref={attachHost}
          />
        ))}
        {tabs.length === 0 ? <p className="slot-empty">{t('shell.empty')}</p> : null}
        {preview === null ? null : (
          <div className={`drop-preview ${preview}`} style={previewStyle(preview)} />
        )}
      </div>
    </section>
  );
}
