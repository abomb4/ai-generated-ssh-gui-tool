---
template_version: 1.0
task_id: TASK-0004
created: 2026-11-23
---

# 工作日志：S1 骨架：可启动窗口、外壳空壳与两条只读命令

## 1 记录格式

```
- [YYYY-MM-DD HH:MM] [阶段] [角色/模型] 动作：...；结果：...；下一步：...
```

## 2 日志

- [2026-11-23 18:36] [S3] [code-generator-rust] 动作：按 OWNER「看起来没问题，至少不像网页了，像 GUI」的验收结论关单；结果：S1 全部完成判据逐条满足——冷启动窗口可见且几何为 1280×800 居中、`app_info` 返回版本/变体/配置目录/数据目录/平台/架构、`pref_snapshot` 驱动主题与缩放、首屏 76.1KB gzip（预算 500KB）、fmt/clippy/test/tsc/eslint/vitest/build 全绿；任务卡置 `done`，三件留痕齐备，`harness-check` 0 error / 0 warning；任务目录归档至 `tasks/archive/TASK-0004/`，`INDEX` 清空本任务；遗留三条偏离待 OWNER 裁定是否回写 DD（devUrl 移除、窗口显示由宿主驱动、AppError 可选字段用 `Box<str>`）；下一步：由新会话开 S4 评审本切片，或直接开 TASK-0005（S2 连接库）

- [2026-11-23 18:33] [S3] [code-generator-rust] 动作：按 OWNER「看起来像网页」的反馈去掉 WebView 的浏览器行为；结果：①新增 `web/src/shell/native-chrome.ts`——全局拦截 `contextmenu`（不再弹 WebView2 的复制/检查/打印菜单）、带 `ctrlKey` 的 `wheel`（不让浏览器缩放抢 `ui.zoom`）、`dragover`/`drop`（否则文件拖入会让 WebView 跳转打开它），提供卸载函数便于后续替换；②`base.css` 关掉 `body` 的 `user-select` 与文本光标，只在 `input`/`textarea`/`[contenteditable]`/`.selectable` 恢复；③`main.tsx` 在渲染前安装拦截；④OWNER 截图确认外壳渲染正确（六菜单、十字段状态栏、空状态文案、亮色跟随系统），日志只有启动与页面加载两条、无告警，关闭时退出码 0，S1 目视验收通过；⑤遗留：`F5`/`Ctrl+R` 属 WebView2 浏览器级快捷键，Tauri 2.12 未透出 wry 的 `browser_accelerator_keys`，要到 S9 平台层用 `webview2-com` 关闭，已记入交接摘要；下一步：等 OWNER 确认右键与框选已消失后关单，再开 S2

- [2026-11-23 18:15] [S3] [code-generator-rust] 动作：修掉「冷启动打开即报 ERR_CONNECTION_REFUSED」；结果：根因是 debug 构建按 `devUrl` 连 `http://localhost:1420`，而开发服务器已退出，WebView2 展示了自己的错误页。处置：①从 `tauri.conf.json` 的 `build` 中删除 `devUrl` 与 `beforeDevCommand`，任何构建都加载内嵌 `web/dist`，页面加载地址实测为 `http://tauri.localhost/`；②`on_page_load` 增加一条加载地址日志，便于日后一眼看出走的是内嵌还是开发服务器；③代价是失去 webview 内 HMR，改前端需 `pnpm --dir web build` 后重启，此偏离 DD 2.4 的「devUrl 指向 1420」，已写入交接摘要待 OWNER 裁定是否回写文档；④应用正常关闭，退出码 0，说明退出路径无残留；下一步：等 OWNER 目视确认外壳渲染

- [2026-11-23 17:45] [S3] [code-generator-rust] 动作：在 OWNER 修好工具链后跑通全部校验门并修掉编译错误；结果：①修 9 处编译错误——`windows-sys` 缺 `Win32_Security` 特性导致 `CreateMutexW` 不存在、`InstanceGuard` 未在模块作用域重导出、`open_append` 返回 `AppError` 与 `io::Result` 上下文不匹配、`get_webview_window` 与 `manage` 缺 `tauri::Manager` 导入、`BuildFlavor::current` 误用 `const fn` 内 match `str`；②clippy `result_large_err`（`AppError` 恰 128 字节）：把 `hint`/`hint_ref`/`detail` 改为 `Option<Box<str>>`，序列化与 TS 类型形状不变；③`PrefValue::Int` 加 `#[ts(type = "number")]`，避免 TS 侧生成 `bigint` 与 JSON 语义冲突；④`cargo fmt/clippy/test` 全绿（Rust 35 条用例），前端 `tsc/lint/vitest/build` 全绿（15 条用例），首屏 gzip 76.1KB（预算 500KB）；⑤冷启动实测发现两个实现缺陷并修掉——`--config-dir` 为相对路径时 WebView2 按 exe 目录解析、导致日志与 WebView 数据分家（改为启动即转绝对路径）；隐藏窗口内 rAF 与定时器被冻结，前端「首帧后 `show()`」永不执行（改为宿主在 `PageLoadEvent::Finished` 时显示窗口，保留 3s 兜底）；下一步：请 OWNER 目视确认外壳渲染（六个菜单、十个状态栏字段、空状态文案、主题），确认后关单并开 S2

- [2026-11-23 15:20] [S0] [task-coordinator] 动作：按接手协议读 AGENTS、INDEX、TASK-0003 交接摘要，确认上游 G1/G2 已过并将 TASK-0003 归档，新建本任务；结果：范围锁定 DD 的 S1 切片（CMP-013、CMP-001、CMP-006），任务卡、交接摘要与日志已建，INDEX 已登记；下一步：建 workspace 与工具链固定文件

## 3 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序（新在前）、模板版本溯源 |
