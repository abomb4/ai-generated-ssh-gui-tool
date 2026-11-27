---
template_version: 1.0
task_id: TASK-0021
updated: 2026-11-27 16:05
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/G4 评审"
next_action: "新会话按评审提示词执行 G4 评审，产出 review.md"
---

# 交接摘要：命令面板与直达连接

## 1 一句话现状

命令面板与「点击终端即聚焦」修复均已完成并全绿，等待新会话做 G4 评审。

## 2 已完成

- 排序纯函数：前缀 → 词边界 → 子序列 → 最近使用四级，空输入按最近使用倒序。
- 条目模型：动作来自注册表（含置灰原因与首键提示），连接按数据生成（名称、主机、用户名可匹配）。
- 浮层：`F1` / `Ctrl+Shift+A` 唤起、上下键跳过置灰项、回车执行、`Esc` 关闭、空态与快捷键页脚。
- 接线：`app.command-palette` 处理器、`ui` 切片打开态与最近使用（上限 20，运行期记忆）。
- 修终端点击不聚焦：终端走 portal，React 合成事件不经过 `SlotView`，改在 `slot-body` 装原生捕获 mousedown，按需 `activateTab`。
- 验证：tsc / eslint 0 error、23 个测试文件 277 条用例全绿、首屏 99.86KB gzip。

## 3 当前卡点

无；G4 未评审。

## 4 下一步（具体到动作）

1. 新会话粘贴「评审提示词」节的提示词，按 `code-reviewer` 技能评审。
2. 按 `review.md` 整改 blocking 项；复评后在原文追加复核记录。
3. 通过后由 OWNER 确认 G4，再 `plan-edit.py finish` 关单并用 `archive-task.py` 归档。

## 5 必须继承的关键决策

- 条目一律来自 `ACTION_DESCRIPTORS` 与连接库切片，面板不另建清单。
- 连接条目等价单击连接清单：`useLayoutStore.openTab`。
- 启用条件在每次打开时重算，避免常驻快照失真。
- 单次最多渲染 50 条，防止 1000 条连接时一次性渲染。
- 终端聚焦用 `slot-body` 原生捕获监听，不用合成事件；点击终端同时把该分屏激活标签设为全局激活。

## 6 不要做的事

- 不新增后端命令；本单元无 Rust 改动。
- 不在本单元改 `actions/key.ts` 的用户绑定注入（属 PU-015）。
- 不改分屏拖拽与 22% 落点逻辑。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `docs/01-requirements.md`（FR-028 至 FR-030）
5. `docs/03-implementation-design.md`（4.3.4「命令面板」、4.3.5「焦点归属」与测试点 TP-035、TP-058）
6. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 未确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能与 .harness/templates/204-review.md 对 TASK-0021 做 S4 评审。

范围（只评这些路径，不要评「全部代码」）：
- web/src/shell/palette/search.ts、model.ts、Palette.tsx 及两个单测
- web/src/stores/ui.ts（paletteOpen / paletteRecent / notePaletteUse）及 ui.test.ts 新增用例
- web/src/actions/invoke.ts（仅 app.command-palette 分支）、actions/invoke.test.ts 新增用例
- web/src/shell/Shell.tsx（仅 Palette 挂载）
- web/src/shell/layout/SlotView.tsx（仅新增的 mousedown 原生监听与 bodyRef）
- web/src/styles/shell.css（命令面板段）、web/src/styles/tokens.css（--palette-* 三个令牌）
- web/src/locales/zh-CN.json（palette.* 九个键）

必读输入：task.md、handoff-context.md、docs/01-requirements.md 的 FR-028 至 FR-030、
docs/03-implementation-design.md 的 4.3.4「命令面板」、4.3.5「焦点归属」与 TP-035、TP-058、
.harness/standards/_common.md 与 .harness/standards/typescript.md。不要读 work-log.md 的实现日志。

G4 判据：blocking 为 0，结论写成一句用户可确认的话。
已知偏离与待确认项，请逐条判定是否接受：
1. FR-030 快捷命令数据源未做——S7 尚无 snippet_* 命令，已登记遗留承接 PU-019、PU-020。
2. FR-031 设置项跳转不在本单元（PU-025）。
3. 面板单次最多渲染 50 条，未做虚拟滚动；连接库 1000 条时超出部分靠继续输入收窄。
4. 前端未装 testing-library，渲染与按键交互无组件用例，排序与置灰由纯函数用例覆盖（交互用例基建是既有遗留）；点击终端聚焦为原生监听，同样无自动化用例。
5. 最近使用只存在于内存且上限 20，重启清空，符合 DD-0001 4.3.4。
6. 终端经 portal 渲染，React 合成事件不经过 SlotView，故聚焦改用原生捕获 mousedown；请判定该做法与「点击终端即聚焦」的副作用（同时把该分屏激活标签设为全局激活、清除未读标记）是否可接受。

产出：.harness/tasks/active/TASK-0021/review.md；复评在原文追加复核记录。
角色分离要求：新开会话评审，不读实现过程日志，不与实现共用上下文。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
