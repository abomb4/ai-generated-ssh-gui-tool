// 窗格区：按布局树递归渲染分屏与分隔条。
// Ref: TASK-0007 / FR-013、FR-017、DD-0001 4.3.1「组件树」、4.3.2「渲染」
//
// 布局只在内存；重启后 store 重新建一个空分屏，不读任何布局文件。
// 节点用自身标识做 key，比例只改 flexGrow，不重建子节点。

import { Fragment, useRef } from 'react';
import type { JSX } from 'react';

import { useLayoutStore } from '../../stores/layout';
import type { LayoutNode } from './tree';
import { TerminalHosts } from './hosts';
import { Resizer } from './Resizer';
import { SlotView } from './SlotView';
import { TerminalLayer } from './TerminalLayer';

/** 比例缺失时的兜底权重，与均分权重一致。 */
const DEFAULT_FLEX_GROW = 1;

export function LayoutView(): JSX.Element {
  const root = useLayoutStore((state) => state.root);
  const focusGroupId = useLayoutStore((state) => state.focusGroupId);
  const hostsRef = useRef<TerminalHosts | null>(null);
  if (hostsRef.current === null) {
    hostsRef.current = new TerminalHosts();
  }
  const hosts = hostsRef.current;

  const renderNode = (node: LayoutNode): JSX.Element => {
    if (node.kind === 'group') {
      return (
        <SlotView
          key={node.id}
          group={node}
          focused={node.id === focusGroupId}
          hosts={hosts}
        />
      );
    }
    return (
      <div key={node.id} className={`layout-split ${node.direction}`}>
        {node.children.map((child, index) => (
          <Fragment key={child.id}>
            {index === 0 ? null : (
              <Resizer
                splitId={node.id}
                direction={node.direction}
                index={index - 1}
                ratios={node.ratios}
              />
            )}
            <div
              className="layout-cell"
              style={{ flexGrow: node.ratios[index] ?? DEFAULT_FLEX_GROW }}
            >
              {renderNode(child)}
            </div>
          </Fragment>
        ))}
      </div>
    );
  };

  return (
    <main className="workspace workspace-tabs">
      <div className="layout-root">{renderNode(root)}</div>
      <TerminalLayer hosts={hosts} />
    </main>
  );
}
