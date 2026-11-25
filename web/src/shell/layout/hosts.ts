// 终端视图宿主：每个标签一个常驻 DOM 容器。
// Ref: TASK-0007 / FR-013、FR-015、知识 L-013、L-016、DD-0001 4.3.2「渲染」
//
// 容器与终端实例都不属于某个分屏：标签在分屏之间移动时只把容器换个父节点，
// 组件不会卸载，xterm 实例与回滚内容因此保留；标签关闭才 `release`。

/** 标签到宿主容器的映射；容器由本类创建，React 通过 portal 渲染进去。 */
export class TerminalHosts {
  private readonly hosts = new Map<string, HTMLDivElement>();

  /** 取标签的宿主容器，不存在则创建（幂等，可在渲染期调用）。 */
  acquire(tabKey: string): HTMLDivElement {
    const existing = this.hosts.get(tabKey);
    if (existing !== undefined) {
      return existing;
    }
    const host = document.createElement('div');
    host.className = 'term-portal';
    host.dataset['tabKey'] = tabKey;
    this.hosts.set(tabKey, host);
    return host;
  }

  /** 标签已关闭：摘掉容器，连带卸载终端视图并销毁 xterm。 */
  release(tabKey: string): void {
    const host = this.hosts.get(tabKey);
    if (host === undefined) {
      return;
    }
    host.remove();
    this.hosts.delete(tabKey);
  }

  /** 当前持有容器的标签键。 */
  keys(): string[] {
    return [...this.hosts.keys()];
  }
}
