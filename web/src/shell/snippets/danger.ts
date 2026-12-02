// 危险命令预检：保存前判断是否命中危险模式表，供二次确认使用。
// Ref: TASK-0024 / FR-027、DD-0001 4.3.6「危险模式表」
//
// 权威判定在核心层：`snippet_save` 会重算并落盘 `danger`。本文件只做保存前提示，
// 与 `crates/core/src/config/snippet.rs` 的六条模式逐条对应，任一处改动必须同步。

/** 危险模式：说明与匹配规则，顺序与设计表一致。 */
export const DANGER_PATTERNS: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: 'rm -rf', pattern: /rm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+/i },
  { label: 'mkfs', pattern: /\bmkfs(\.[a-z0-9]+)?\b/i },
  { label: 'dd', pattern: /\bdd\s+.*\bof=\/dev\//i },
  { label: 'reboot', pattern: /(^|[;&|]\s*)reboot\b/i },
  { label: 'shutdown', pattern: /(^|[;&|]\s*)shutdown\b/i },
  { label: 'systemctl stop', pattern: /systemctl\s+stop\b/i },
];

/**
 * 列出命中的危险模式说明；逐行、大小写不敏感，任一行命中即整条标记。
 *
 * @param content 命令全文
 * @returns 命中的模式说明，按模式表顺序去重；未命中为空数组
 */
export function dangerTags(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const tags: string[] = [];
  for (const entry of DANGER_PATTERNS) {
    const hit = lines.some((line) => entry.pattern.test(line));
    if (hit && !tags.includes(entry.label)) {
      tags.push(entry.label);
    }
  }
  return tags;
}

/**
 * 命令正文是否命中危险模式。
 *
 * @param content 命令全文
 * @returns 命中任意模式时为 `true`
 */
export function isDangerous(content: string): boolean {
  return dangerTags(content).length > 0;
}
