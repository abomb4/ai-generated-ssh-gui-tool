// 关闭确认判定：纯函数，便于单测。
// Ref: TASK-0007 / FR-013、FR-016

/** 窗口关闭：仍有打开的标签时需要确认，避免误断全部连接。 */
export function shouldConfirmWindowClose(openTabs: number): boolean {
  return openTabs > 0;
}

/** 分屏关闭：分屏内还有标签时需要确认，避免一次关掉一批会话。 */
export function shouldConfirmGroupClose(groupTabs: number): boolean {
  return groupTabs > 0;
}
