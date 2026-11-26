// 终端层：每个标签一个 portal，宿主容器由分屏节点挂载。
// Ref: TASK-0007 / FR-013、FR-015、知识 L-013、L-016
//
// 终端视图的挂载点不随布局树变化：portal 固定指向标签自己的宿主容器，
// 分屏重排或标签跨分屏移动都不会卸载 xterm，也不会重连会话。
// 终端视图按需加载：无会话首屏不必解析 xterm，缩短启动到首帧的时间（TASK-0015）。

import { lazy, Suspense, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { JSX } from 'react';

import { useLayoutStore } from '../../stores/layout';
import { useSessionsStore } from '../../stores/sessions';
import { activeTabKeys } from './tree';
import type { TerminalHosts } from './hosts';

/// 终端视图与 xterm 只在真正有标签时加载。
const TerminalView = lazy(async () => {
  const module = await import('../terminal/TerminalView');
  return { default: module.TerminalView };
});

interface TerminalLayerProps {
  readonly hosts: TerminalHosts;
}

export function TerminalLayer({ hosts }: TerminalLayerProps): JSX.Element {
  const tabs = useSessionsStore((state) => state.tabs);
  const root = useLayoutStore((state) => state.root);
  const visible = useMemo(() => activeTabKeys(root), [root]);

  useEffect(() => {
    const alive = new Set(tabs.map((tab) => tab.key));
    for (const tabKey of hosts.keys()) {
      if (!alive.has(tabKey)) {
        hosts.release(tabKey);
      }
    }
  }, [tabs, hosts]);

  return (
    <>
      {tabs.map((tab) =>
        createPortal(
          <Suspense fallback={null}>
            <TerminalView
              key={tab.key}
              tabKey={tab.key}
              connId={tab.connId}
              active={visible.has(tab.key)}
              reconnectTick={tab.reconnectTick}
            />
          </Suspense>,
          hosts.acquire(tab.key),
          tab.key,
        ),
      )}
    </>
  );
}
