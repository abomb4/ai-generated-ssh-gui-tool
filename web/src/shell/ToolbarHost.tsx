// 工具栏容器：命令发送栏与快捷命令栏两行，停靠在菜单栏下方。
// Ref: TASK-0027 / FR-023、FR-026、DD-0001 4.3.5「工具栏」
//
// 本任务只做最小挂载，保证两行落在菜单栏与工作台之间；停靠、锁定、显隐与
// 拖拽排序由 PU-021 在本容器上补齐，两行各自的发送语义不随之改变。

import type { JSX } from 'react';

import { QuickBar } from './QuickBar';
import { SendBar } from './SendBar';

export function ToolbarHost(): JSX.Element {
  return (
    <div className="toolbar-host" data-focus-area="toolbar">
      <SendBar />
      <QuickBar />
    </div>
  );
}
