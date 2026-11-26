---
template_version: 1.1
task_id: TASK-0015
updated: 2026-11-26 11:50
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3-05 校验与交接"
next_action: "请 OWNER 在浅色与暗色主题各启动一次，确认窗口出现时外壳已就绪、无黑/白空帧"
---

# 交接摘要：启动性能优化（NFR-001）

## 1 一句话现状

显示时机已改为「前端主体框架挂载完成」：`Shell` 的布局副作用上报 `shell_ready`（含有效主题），宿主先按主题设背景再显示；冒烟样本 `shell_ready` 1739ms、`window_shown` 1739ms、`dark=Some(false)`，窗口出现时外壳已挂载。release 环境段仍为中位 1400ms，代码侧无 >50ms 可优化段。

## 2 已完成

- 新建 TASK-0015，任务卡、交接摘要、日志三件齐全并登记 `tasks/INDEX.md`。
- `docs/04-implementation-plan.md` 登记 PU-034 并置为进行中。
- S3-01：宿主阶段打点与前端 `startup:mark` 上报；`页面加载` 日志区分 Started / Finished 并带 `elapsed_ms`。
- S3-02：6 次 debug 采样，环境段 1026–10442ms，页面段 147–644ms。
- S3-03：`TerminalLayer` 改 `React.lazy` 加载 `TerminalView`，主 chunk gzip 193.0KB→90.4KB，xterm 393.5KB 按需加载。
- S3-04：11 次 release 采样，环境段中位 1400ms（最小 879ms），页面段中位 190ms，`window_shown` 中位 1661ms；exe 创建到 `run` 入口 230/274/642ms。
- S3-06：移除 `PageLoadEvent::Finished` 显示；`Shell` 的 `useLayoutEffect` 上报 `shell_ready` 与 `dark`，宿主 `set_background_color`（亮 #f4f5f7 / 暗 #14161a）后 `show()`；前端删除 `nextPaint`/`revealWindow`。
- 校验门：fmt、clippy、宿主 39 条、tsc、eslint、vitest 134 条、vite build、首屏 90.4KB gzip 全绿。

## 3 当前卡点

无。需要 OWNER 在浅色与暗色主题下各目视启动一次，确认窗口出现时没有黑/白空帧。

## 4 下一步（具体到动作）

1. OWNER 切浅色主题启动一次、切暗色主题启动一次，观察窗口出现的第一帧。
2. 若两种主题都无空帧，按本文件「评审提示词」节转 S4，不读实现过程日志。
3. 若仍有空帧，记录主题、现象与当次 `shell_ready`/`window_shown` 日志，再决定是否追加离屏预热或原生 splash。
4. 评审时 `startup:mark` 事件、`shell_ready` 显示驱动与主题背景都要按已登记偏离逐条判定。

## 5 必须继承的关键决策

- 先测量后优化；没有日志证据不改启动行为。
- 前端打点走 Tauri 事件 `startup:mark`（`core:event:default` 已含 `allow-emit`），不新增 IPC 命令。
- 窗口显示由 `shell_ready` 驱动，不再用 `PageLoadEvent::Finished`，也不依赖隐藏窗口里的 rAF/定时器。
- 窗口背景取 `tokens.css` 的 `--bg-0`：亮 `#f4f5f7`、暗 `#14161a`，显示前按 `shell_ready` 携带的有效主题设置。
- 终端视图按需加载，首屏不解析 xterm；无会话时不得回退成静态 import。

## 6 不要做的事

- 不要再用第二个 WebView 做启动画面：它仍要付一次环境初始化，只会更慢。
- 不要把窗口显示改回 `PageLoadEvent::Finished`：该事件早于主题应用与 React 提交，必然出现异色空帧。
- 不要为了凑指标把 `NFR-001` 的 1.5s 改成更宽的数字。
- 不要把启动打点写成业务事件或持久化数据。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `docs/01-requirements.md`（`NFR-001`）
5. `docs/03-implementation-design.md`（4.2.1 启动与退出）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认（`NFR-001` 在 REQ-0001 内） | OWNER |
| G2 设计 | 已确认（`DD-0001` 4.2.1） | OWNER |
| G4 评审 | 未确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0015 做 S4 评审。
范围：crates/app/src/startup.rs、crates/app/src/lib.rs、crates/app/src/window.rs、
web/src/startup.ts、web/src/main.tsx、web/src/shell/Shell.tsx、
web/src/shell/layout/TerminalLayer.tsx、docs/04-implementation-plan.md 的 PU-034 行。
必读：task.md、handoff-context.md、standards/_common.md、standards/rust.md、standards/js-ts.md、
DD-0001 4.2.1「启动与退出」、REQ-0001 的 NFR-001；不读 work-log.md 的实现过程。
判据：blocking 为 0；已登记偏离逐条判定是否接受：①startup:mark 未登记 DD-0001 5.2；
②TerminalView 懒加载与主题背景未回写 DD 4.3；③窗口显示由 shell_ready 驱动而非
PageLoadEvent::Finished（更接近 DD 4.2.1 第 7 步「前端就绪后再显示」的原意，需确认口径）。
产出：.harness/tasks/active/TASK-0015/review.md
要求：新会话执行，不与实现会话共用上下文；结论写成用户可确认的一句话。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
