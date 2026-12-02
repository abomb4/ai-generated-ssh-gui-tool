---
template_version: 1.0
task_id: TASK-0025
updated: 2026-12-02 15:15
stage: S4
status: in_progress
stakeholder: OWNER
---

# 工作日志：修复标签拖拽到终端区无法分屏

## 1 使用说明

最新记录在最前面；每条写「动作 / 结果 / 下一步」，不复述任务卡内容。

## 2 日志

- [2026-12-02 15:15] [S4] [task-coordinator] 动作：接收 `OWNER` 的 `G4` 确认与真机回执「tab 拖拽可以用」，把 `RV-0012` 升 1.0 作基线、`task.md` 置 done，按 `archive-task.py` 归档并登记双索引；结果：`TASK-0025` 关单，无遗留项；下一步：按计划开 `PU-020`、`PU-021`、`PU-025` 的实现任务
- [2026-12-02 14:56] [S4] [code-reviewer] 动作：复评 `RV-0012` 整改，逐条核对 R-001 至 R-004，复跑 `tsc`、`eslint`、`vitest`、`npm run build`、`check:size` 与 `harness-check`；结果：四条 minor 全部关闭、无新增问题，`review.md` 升 v0.2，实测合计 117.3KB gzip（原留痕写的 `index` 110.10KB 已按实测更正），`OWNER` 已真机确认拖拽可用；下一步：`OWNER` 确认 G4 后升 1.0 并归档（说明：上两条整改记录的时间戳 15:10 / 15:50 晚于本机时钟，以本条实测时间为准）
- [2026-12-02 15:50] [S4] [code-generator-js-ts] 动作：按 `RV-0012` v0.1 完成整改——R-001 把 `SlotView` 注释里的评审条目号改为 `TASK-0025` / `FR-013` / `DD-0001` 4.3.2「布局树」操作 6，R-002 补 `TASK-0025` 追溯行，R-004 把 `preventDefault` 与 `setPreview(null)` 提到取数据之前；R-003 新增 `SlotView.test.ts` 三条 jsdom 用例（右缘 drop 调 `dropTab(..., 'right', 1)`、`dragleave` 清预览、空数据 drop 清预览且不派发）；结果：`tsc` 0 error、`eslint` 0 error、`vitest` 31 文件 359 条通过、生产构建通过（`index` 110.10KB gzip）；下一步：新会话复评 `RV-0012`
- [2026-12-02 15:10] [S4] [code-generator-js-ts] 动作：R-003 尝试补组件级用例，先登记依赖决策再加入 `jsdom`——理由：`SlotView` 的拖拽监听挂在宿主容器上，只有真实 DOM 才能验证派发路径，node 环境无法构造；版本取 `jsdom@^31.0.1`（vitest 2.1 的 `jsdom` 环境仅依赖该包）；不引入 `@testing-library/react`：React 19 自带 `act`，配合 `react-dom/client` 与原生 `dispatchEvent` 足以覆盖本用例，少一个依赖；mock 范围：不 mock zustand，布局与会话用真实切片、只把 `dropTab` 替换为 spy，`TerminalHosts` 用真实类（jsdom 提供 `document`），不渲染 `TerminalLayer` 也不 mock prefs（`snapshot` 为 null 走默认值），`getBoundingClientRect` 在用例内对 `.slot-body` 单点打桩，`dataTransfer` 用最小桩对象；下一步：写用例并跑门禁
- [2026-12-02 14:30] [S4] [code-reviewer] 动作：新会话按 `templates/204-review.md` 评审 `1ab2bec` 的 `SlotView` 拖拽接线，复跑 `tsc`、`eslint`、`vitest`（30 文件 356 条）与 `harness-check`；结果：`RV-0012` v0.1，blocking 0、minor 4（悬空评审引用、缺本任务追溯行、接线无自动化用例、空数据落点未清预览），结论通过；下一步：`OWNER` 确认 G4 并真机走查右缘分屏与标签条并入
- [2026-12-02 14:10] [S3] [code-generator-js-ts] 动作：无头 Edge 复现定位根因，把拖拽监听从 React 合成事件改为宿主容器原生捕获；结果：修复后拖拽右缘产生 `splits=1`、分组为 `g1:t2` 与 `g2:t1`，tsc/eslint 0 error、356 条用例通过、首屏 117.3KB；下一步：新会话执行 S4 评审
