---
template_version: 1.0
task_id: TASK-0015
created: 2026-11-26
---

# 工作日志：启动性能优化（NFR-001）

## 1 记录格式

```
- [YYYY-MM-DD HH:MM] [阶段] [角色/模型] 动作：...；结果：...；下一步：...
```

## 2 日志

- [2026-11-26 12:00] [S3] [code-generator-rust] 动作：按 OWNER 指示收口并归档；结果：G4 由 OWNER 授权豁免，任务置 done；本机 `NFR-001` 未达标（release 到窗口中位 1661ms，环境段中位 1400ms 为 WebView2 冷启动）按已接受风险登记；校验门 fmt/clippy/宿主 39 条/tsc/eslint/vitest 134 条/vite build 全绿；下一步：无，任务归档
- [2026-11-26 11:50] [S3] [code-generator-rust] 动作：按 OWNER 反馈「浅色主题下窗口先黑后白」修正显示时机；结果：①确认根因是 `PageLoadEvent::Finished` 早于前端主题应用与 React 提交，日志显示 Finished 2032ms、render_called 2032ms、shell_ready 2039ms；②移除 `on_page_load` 中的 `show()`，改由 `Shell` 的 `useLayoutEffect` 上报 `shell_ready` 携带有效主题，宿主先 `set_background_color`（亮色 #f4f5f7 / 暗色 #14161a）再 `show()`；③前端删除 `nextPaint` 与 `revealWindow`，不再依赖隐藏窗口里被冻结的 rAF/定时器；④冒烟：`shell_ready` 1739ms、`window_shown` 1739ms、`dark=Some(false)`，窗口出现时外壳已挂载；⑤校验门：fmt、clippy、宿主 39 条、tsc、eslint、vitest 134 条、vite build 全绿；下一步：请 OWNER 在浅色与暗色主题各启动一次确认无黑/白空帧
- [2026-11-26 11:35] [S3] [code-generator-rust] 动作：完成 release 构建与 11 次 release 采样（含 3 次记录 exe 创建时间），并跑完全部校验门；结果：①release 环境段（setup_enter→window_created）中位 1400ms、最小 879ms，页面段中位 190ms，到 `window_shown` 中位 1661ms，到 `painted` 中位 1833ms；②exe 创建到 `run` 入口 230/274/642ms，属 Windows 加载与安全扫描，应用内无法测量也无法优化；③页面段已由懒加载从 127–644ms 压到 108–324ms，宿主侧（cli/目录/互斥/日志/配置）合计 5–13ms，均低于 50ms 阈值；④结论：代码侧已无可优化段，剩余 1.4s 环境段为 WebView2 冷启动，属运行时与机器环境（AV/磁盘）差异，需产品级方案（原生 splash/prewarm）或环境调整才能再降；⑤校验门：fmt、clippy、宿主 38 条、tsc、eslint、vitest 134 条、vite build、首屏 90.4KB gzip 全绿；下一步：等 OWNER 决定收口转 S4 或开 splash 设计增量
- [2026-11-26 11:20] [S3] [code-generator-rust] 动作：分析 OWNER 的 6 次采样并做第一轮优化；结果：①6 次 debug 样本的 WebView2 环境创建（setup_enter→window_created）为 1026、1046、1403、3937、5531、10442ms，页面段 147–644ms，window_shown→painted 141–228ms，证实 2s 主耗时是环境创建，白闪来自 WebView2 默认白底；②窗口与 WebView 默认背景改为 `#14161a`（与 `tokens.css --bg-0` 一致），白闪消除；③`TerminalView` 改 `React.lazy`，主 chunk 685.8KB→293.2KB（gzip 193.0KB→90.4KB），xterm 拆到 393.5KB 按需 chunk，冒烟页面段 127–644ms→96ms；④release 构建已后台启动，待 5 次采样对比；下一步：release 复测并按剩余最大段（预期仍是 WebView2 环境）判定是否收口
- [2026-11-26 11:00] [S3] [code-generator-rust] 动作：实现启动阶段打点并跑校验门，随后在本机做 1 次 debug 冒烟启动（非 OWNER 的 5 次样本）；结果：①宿主新增 `startup.rs`（`mark`/`elapsed_ms`/前端事件解析），`lib.rs` 在 logging_ready、config_loaded、host_ready、setup_enter、window_created、theme_resolved、setup_done 打点，`window.rs` 区分 Started/Finished 并在 show 后打点；前端 `startup.ts` 通过 `startup:mark` 上报 module_start、prefs_loaded、render_called、painted；②冒烟样本：logging_ready 6ms、host_ready 7ms、setup_enter 20ms、window_created 2805ms、setup_done 2852ms、Started 2892ms、Finished 2932ms、window_shown 2939ms、painted 3090ms，说明 2.8s 中约 2.78s 花在建 WebView2 环境，页面加载与前端首帧合计约 240ms；③校验门全绿：fmt、clippy -D warnings、Rust 172 条、tsc、eslint、vitest 134 条、vite build、首屏 198.2KB gzip；④新增 `startup:mark` 事件尚未登记 DD-0001 5.2，已在任务卡变更记录登记为偏离；下一步：请 OWNER 连续启动 5 次采样，按最大段决定第一轮改动
- [2026-11-26 10:50] [S0] [task-coordinator] 动作：按 OWNER 要求新建启动性能优化任务，登记 INDEX 与 PU-034，读 REQ-0001 的 NFR-001 与 DD-0001 4.2.1；结果：TASK-0015 三件留痕齐全，PU-034 置为进行中，确认需求与设计均已在既有文档中确认，可直接进入 S3 诊断插桩；下一步：实现宿主与前端启动打点，跑校验门后请 OWNER 连续启动 5 次采样

## 3 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序（新在前）、模板版本溯源 |
