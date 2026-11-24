---
template_version: 1.0
task_id: TASK-0004
updated: 2026-11-23 18:15
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3-05 校验门全绿（fmt/clippy/test/tsc/lint/vitest/build，首屏 76.1KB），冷启动已修好两处运行时缺陷，浏览器化行为已去除"
next_action: "请 OWNER 确认右键菜单与文字框选已消失；确认后登记 S1 判据通过、关单归档，再开 S2 连接库任务"
---

# 交接摘要：S1 骨架：可启动窗口、外壳空壳与两条只读命令

## 1 一句话现状

S1 代码完成、校验门全绿、冷启动目视通过（OWNER 截图确认六菜单 / 十字段状态栏 / 空状态文案 / 亮色跟随系统），并已去掉 WebView 的浏览器行为（右键菜单、文字框选、Ctrl+滚轮缩放、文件拖入导航）；只剩 `F5`/`Ctrl+R` 这类 WebView 级快捷键记在待办。

## 2 已完成

- 工程骨架：Cargo workspace（`lithterm-core` 不依赖 tauri）、`rust-toolchain.toml`（channel 1.100.0）、`rustfmt.toml`、`deny.toml`、`.gitignore`、`README.md`。
- 核心层：49 条错误码枚举（宏生成，`ALL` 与设计表同序）+ `AppError`（字段与 ARCH 8.3 一致）、偏好快照与有效值（默认值、类型校验、缩放夹取、主题合成）。
- 宿主层：启动序列（参数 → 目录 → 单实例 → 日志 → 窗口）、目录解析（命令行覆盖 / 便携标记 / 用户目录，均预创建）、Windows 命名互斥体单实例、按大小滚动的日志（2MB × 5）、主窗口（1280×800、居中、WebView 数据目录按实例分离）、`app_info` 与 `pref_snapshot` 两条命令。
- 界面层：`tokens.css`（暗/亮两套变量 + `--ui-zoom` 倍率）、外壳三段、六菜单标题、十字段状态栏、空状态文案、CSP、`gateway`/`parse`（运行时校验）、`errors`（错误归一）、prefs 切片、启动时先取快照再渲染再显示窗口。
- 脚本：`gen-types.mjs`（ts-rs 生成 + `--check` 比对）、`check-size.mjs`（首屏 gzip 预算）、`gen-icon.py`（ICO 生成）。
- 校验结果：`cargo fmt --check`、`cargo clippy -D warnings`、`cargo test --workspace`（35 条）、`tsc --noEmit`、`eslint`、`vitest`（15 条）、`vite build` 全绿；首屏 gzip 76.1KB（预算 500KB）。

## 3 当前卡点

无技术卡点。只差 OWNER 一句「右键和框选确实没了」的确认，即可登记 S1 判据通过并关单。

## 4 下一步（具体到动作）

1. OWNER 在窗口里试右键、拖选文字：两者都应无反应，则 S1 判据全部满足，关单归档。
2. 关单后开 S2（连接库）：按 DD 8.1 的 S2 行，先落配置仓储（五文件单写者、原子写、迁移链）再接连接清单视图。
3. S9 平台层补 `F5`/`Ctrl+R` 拦截（需 `webview2-com` 调 `SetAreBrowserAcceleratorKeysEnabled(false)`）。

## 5 必须继承的关键决策

- `devUrl` 已从 `tauri.conf.json` 移除，**任何构建都加载内嵌 `web/dist`**；不会再出现 localhost:1420 拒绝连接的错误页。代价：失去 webview 内的 HMR，改前端需 `pnpm --dir web build` 后重启。这条与 DD 2.4「`devUrl` 指向 1420」不一致，待 OWNER 裁定是否回写 DD。
- 窗口显示时机：宿主在 `PageLoadEvent::Finished` 调 `show()`，前端不再负责显示（隐藏窗口内 rAF/定时器被冻结，前端自显示不可靠）；3s 兜底保留。
- `AppError` 的三个可选文本字段用 `Option<Box<str>>`，只为把 `Result` 的 Err 变体压到 128 字节以下以满足 `clippy::result_large_err`；JSON 与 TS 形状不变。
- `--config-dir` 一律在启动时转绝对路径：WebView2 等平台接口按 exe 目录解析相对路径，不转会出现「日志与 WebView 数据分家」。
- 单实例按数据目录而非 bundle identifier，Windows 用 `Local\lithterm.<sha256(路径) 前 16 位>`；参数转交留到 S3。

## 6 不要做的事

- 不要恢复 `devUrl`：已验证会让窗口加载失败页。
- 不要在组件里写中文或视觉字面量：文案走 `locales`，值走 `tokens.css`。
- 不要把 S1 之外的命令加进来（面板、动作、会话相关全部未实现）。
- 不要改 `PrefValue` 的 `#[ts(type = "number")]`：否则 TS 会生成 `bigint`，与 JSON 数字语义冲突。
- 不要用 `rm -rf` 清理 `.devdata`（本环境有批量删除保护，且多个 run 目录可共存，换新目录即可）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/tasks/INDEX.md`
3. `task.md`（任务分解定位断点）
4. `docs/03-implementation-design.md`（先读阅读地图，S1 只需工程骨架、共享模型、宿主层、外壳）
5. `docs/02-architecture-design.md` 的 4.1、4.3（目录与实例模型）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-20 |
| G2 设计 | 已确认 | OWNER / 2026-11-20 |
| G4 评审 | 未开始（S1 关单后另开 S4 会话评审本切片） | — |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
