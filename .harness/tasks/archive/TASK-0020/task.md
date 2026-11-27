---
template_version: 1.1
doc_id: TASK-0020
title: "S6 按键解析：组合键归一、五级优先级与裸 Ctrl 归属"
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-11-27
updated: 2026-11-27
related_tasks: ["TASK-0001", "TASK-0017", "TASK-0018"]
---

# 任务：S6 按键解析：组合键归一、五级优先级与裸 Ctrl 归属

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本任务承接实现计划 `PU-014`，只覆盖其中与按键解析相关的部分：

- `FR-033`：终端聚焦时未被用户自定义覆盖的裸 `Ctrl` 组合一律下发远端，唯一例外是 `Ctrl+C`；出厂绑定只使用 `Ctrl+Shift`、`Ctrl+Alt` 与 `F1` 至 `F12`。
- `DD-0001` 4.3.4「组合键的规范形式」与「按键解析顺序」：归一规则、五级优先级、作用域判定。
- `DD-0001` 7.3 `TP-033`：裸 `Ctrl+W` 归属、绑定后应用优先、IME 期间不拦截、`Ctrl+C` 双语义、三种写法归一与符号键位。

`FR-032` 的自定义绑定存储、每动作 4 个上限与冲突提示由 `PU-015` 承担，本任务只预留用户绑定入参。

## 2 目标与验收标准

- 目标：按键解析收敛到一处纯函数实现，按设计顺序判定 IME、`Ctrl+C`、用户绑定、裸 `Ctrl` 下发、出厂绑定与默认行为；外壳只按解析结果执行或放行。
- 验收标准：
  - 给定终端聚焦且无用户绑定，按裸 `Ctrl+W`，解析结果应为「下发远端」且不阻止默认行为。
  - 给定把 `session.close-tab` 的用户绑定设为 `Ctrl+W`，终端聚焦时再按，解析结果应为该动作且来源为用户绑定。
  - 给定 IME 组合中按 `F1`，解析结果应为不拦截。
  - 给定有选区与无选区各按一次 `Ctrl+C`，前者为复制、后者为下发中断。
  - 给定 `Ctrl+Shift+w`、`Shift+Ctrl+W`、`Ctrl+Shift+W` 三种写法，归一结果完全相同；`\` 与 `-` 归一为 `Backslash` 与 `Minus`。
  - 给定 `Ctrl+Shift+W` 且焦点不在终端，`terminal` 作用域的动作不触发，`window` 与 `global` 作用域的动作照常触发。
  - 给定对话框打开，`window` 作用域的标签类快捷键不触发。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `web/src/actions/key.ts`：平台值来源、组合键归一、五级解析纯函数与单测 | `keybindings.json` 的读写与 `key_*` 命令（PU-015） |
| `web/src/shell/terminal/keys.ts`：终端归属判定（`Ctrl+C` 双语义、裸 `Ctrl`、中键） | 快捷键编辑器界面与冲突提示（PU-015） |
| 外壳安装全局按键路由；`TerminalView` 去掉临时直判、查找键位改由注册表出厂绑定驱动 | 命令面板条目与排序（PU-017） |
| 查找条状态迁入 `useUiStore`（遗留台账「查找条状态的切片归属」） | 面板聚焦的完整焦点枚举与四类区域（PU-018 起） |
| 菜单平台值改读宿主 `app_info`，保留 S9 前的 UA 兜底 | 出厂绑定增删（属注册表，已由 PU-013 定稿） |

## 4 已知约束

- 用户自定义绑定尚无持久化来源，运行期按空表接入，`PU-015` 接入后不改解析函数签名。
- 44 条动作尚未接线（见实现计划遗留台账），解析命中未接线动作时视为未命中，避免吞掉按键。
- 仓库无 jsdom 与 testing-library，DOM 安装层只做类型与构建校验，纯函数按单元用例覆盖。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/actions/key.ts` | done |
| S3 | `web/src/actions/key.test.ts` | done |
| S3 | `web/src/shell/terminal/keys.ts` | done |
| S3 | `web/src/shell/terminal/keys.test.ts` | done |
| S3 | `web/src/stores/ui.ts`、`ui.test.ts` | done |
| S4 | `review.md`（`RV-0007` v1.0） | confirmed |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 实现 | done | G4 已确认 | OWNER / 2026-11-27 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0020/S0 | S0 | 建任务与交接文件、登记实现计划与索引 | — | done | 本文件、`handoff-context.md`、`work-log.md` | 2026-11-27 已登记 |
| TASK-0020/S3-01 | S3 | 组合键归一与五级解析纯函数、平台值来源、单测 | S0 | done | `web/src/actions/key.ts`、`key.test.ts` | 2026-11-27 完成，25 条用例 |
| TASK-0020/S3-02 | S3 | 终端归属判定与外壳接入：全局按键路由、`TerminalView` 去临时直判、查找条状态迁入 `ui` 切片 | S3-01 | done | `web/src/shell/terminal/keys.ts`、`TerminalView.tsx`、`Shell.tsx`、`stores/ui.ts` | 2026-11-27 完成 |
| TASK-0020/S3-03 | S3 | 静态检查与用例收尾、遗留台账回写、生成 S4 评审提示词 | S3-02 | done | 实现计划台账、`handoff-context.md` | 2026-11-27 完成，tsc/eslint 0 error、256 条用例 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-27 | 初始建任务（基于模板 v1.1）：承接 PU-014 | task-coordinator |
| 2026-11-27 | 编码与自查完成，提交 S4 评审 | code-generator-js-ts |
| 2026-11-27 | G4 通过（`RV-0007` v1.0，blocking 0、minor 9），九条 minor 按批次登记遗留，任务关单归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
