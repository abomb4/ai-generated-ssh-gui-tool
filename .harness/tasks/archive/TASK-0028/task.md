---
template_version: 1.2
doc_id: TASK-0028
title: "S7 工具栏容器与状态栏（PU-021）"
mode: full
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-12-02
updated: 2026-12-02
related_tasks: ["TASK-0001", "TASK-0027"]
---

# 任务：S7 工具栏容器与状态栏（PU-021）

## 1 模式判定

- 判定：full。不满足 lite：①改动跨 `stores/panels.ts`、`actions/registry.ts`、`actions/invoke.ts`、`ToolbarHost`、`SendBar`、`QuickBar`、`Shell`、样式与文案共八个以上文件；②新增工具栏运行期状态与五个动作的接线，属跨模块接口变化；③按 OWNER 真机反馈改写 `DD-0001` 4.3.5 的默认停靠与工具栏交互，涉及已确认设计基线；④承载 `FR-026`、`FR-037` 的验收。判不准按 full 处理。

## 2 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本任务承载实现计划 `PU-021`，并直接落实 OWNER 于 2026-12-02 的真机反馈，原文如下：

```text
1. 这两栏应该有标题的，右键可以隐藏掉，菜单里可以找到他再展示出来
2. 这两栏应该有排序功能的，哪个在上面哪个在下面，拖拽、锁定功能
3. 这两栏应该在底部而不是顶部
4. 输入框第一行都不知道跑哪去了
5. 看输入框末尾能不能加一个 expand 按钮，上下放大，类似弹窗那样 焦点换了就缩回去
6. 这两栏看能不能压缩高度，到 28 px 左右，边距等尽可能维持在大致能看的比较小的尺寸
```

## 3 目标与验收标准

- 目标：把两条工具栏从「直接挂在顶部的最小行」升级为可标题化、可隐藏、可排序、可锁定、可停靠的容器，并修复发送框首行裁切、补齐展开编辑。
- 验收标准：
  - 给定默认启动，两条工具栏应停靠在工作台下方、状态栏上方，顺序为命令发送在上、快捷命令在下，整体处于锁定态。
  - 给定工具栏区域右键，菜单应列出两条栏目的显示勾选、锁定、停靠顶/底；取消勾选后该行消失，从「视图 › 工具栏」或右键菜单可恢复且顺序保持。
  - 给定解锁后拖动标题，两条栏目的上下顺序互换，终端区域不位移；重新锁定后拖拽不再生效。
  - 给定「视图 › 工具栏 › 工具栏停靠顶部/底部」，两条栏目整体移动，顺序与显隐不变。
  - 给定发送框输入多行文本，首行完整可见；高度约 28px 一行，边距与控件尺寸按最小可读尺寸。
  - 给定点击发送框末尾的展开按钮，输入区向上（停靠底部）或向下（停靠顶部）展开为浮层；焦点移出工具栏或按 Esc 后收回，文本内容不丢。
  - 状态栏字段仍按 `DD-0001` 4.3.5 的固定顺序显示，不因工具栏改动而变化。

## 4 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 工具栏运行期状态：显隐、顺序、锁定、停靠与默认值 | 工具栏状态落盘与重启恢复（设计明确只按运行期记忆） |
| 五个工具栏动作的接线与菜单勾选态 | 状态栏新增字段；总内存项的行为 |
| 工具栏标题、右键菜单、拖拽排序、锁定、停靠 | 面板与视图迁移逻辑（`TASK-0023` 已完成） |
| 发送框高度、首行裁切修复与展开浮层 | 快捷命令的管理界面（`TASK-0024` 已完成） |
| `DD-0001` 4.3.5 的默认停靠与工具栏交互回写 | 需求文档调整；新增 FR |

## 5 已知约束

- OWNER 真机指令优先于 `DD-0001` 4.3.5 原标题「默认停靠顶部」；本任务同步改写设计并在变更记录标注依据。
- 工具栏状态归 `usePanelStore`（`API-111` 已声明持有工具栏），不新建第二个切片。
- 展开浮层不改变终端尺寸；焦点移出即收回，避免遮挡终端输入。
- 单测环境为 `node`，拖拽与展开只对纯函数与状态迁移做用例，交互走查由 OWNER 真机完成。

## 6 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/stores/panels.ts` | done |
| S3 | `web/src/stores/panels.test.ts` | done |
| S3 | `web/src/actions/registry.ts` | done |
| S3 | `web/src/actions/invoke.ts` | done |
| S3 | `web/src/shell/ToolbarHost.tsx` | done |
| S3 | `web/src/shell/SendBar.tsx` | done |
| S3 | `web/src/shell/QuickBar.tsx` | done |
| S3 | `web/src/shell/Shell.tsx` | done |
| S3 | `web/src/actions/text-menu.ts` | done |
| S3 | `web/src/actions/text-edit.ts` | done |
| S3 | `web/src/actions/text-menu.test.ts` | done |
| S3 | `web/src/styles/tokens.css` | done |
| S3 | `web/src/styles/shell.css` | done |
| S3 | `web/src/locales/zh-CN.json` | done |
| S2 | `docs/03-implementation-design.md` | confirmed（v1.7，4.3.5 已回写） |

## 7 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 已确认（RV-0014 复核 blocking 0） | OWNER / 2026-12-02 |

## 8 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0028/S0 | S0 | 建任务卡、交接摘要、工作日志并登记索引与计划单元 | — | done | 本文件、handoff-context.md、work-log.md | 2026-12-02 |
| TASK-0028/S3-01 | S3 | 工具栏状态（显隐、顺序、锁定、停靠）进面板切片，五个动作接线与勾选态 | S0 | done | `web/src/stores/panels.ts`、`web/src/actions/registry.ts`、`web/src/actions/invoke.ts` | 2026-12-02 |
| TASK-0028/S3-02 | S3 | 工具栏容器：标题、右键菜单、拖拽排序、锁定、停靠与默认底部 | S3-01 | done | `web/src/shell/ToolbarHost.tsx`、`web/src/shell/Shell.tsx` | 2026-12-02 |
| TASK-0028/S3-03 | S3 | 发送框紧凑化、首行裁切修复与展开浮层（焦点移出收回） | S3-02 | done | `web/src/shell/SendBar.tsx`、`web/src/shell/QuickBar.tsx` | 2026-12-02 |
| TASK-0028/S3-04 | S3 | `DD-0001` 4.3.5 回写默认停靠与工具栏交互，补文案与样式令牌 | S3-03 | done | `docs/03-implementation-design.md`、`web/src/locales/zh-CN.json`、`web/src/styles/tokens.css`、`web/src/styles/shell.css` | 2026-12-02 |
| TASK-0028/S3-05 | S3 | 状态迁移用例、静态检查与构建、交接摘要与评审提示词 | S3-04 | done | `web/src/stores/panels.test.ts` | 2026-12-02 |

## 9 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| 无 |  |  |  |  |

## 10 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-12-02 | 初始建任务（基于模板 v1.2），承载 `PU-021` 与 OWNER 真机反馈 | task-coordinator |
| 2026-12-02 | 实现完成：工具栏状态与五个动作接线、标题与右键菜单、拖拽排序与锁定、默认停靠底部、发送框紧凑化与展开浮层；`DD-0001` 升至 v1.7；tsc/eslint/vitest/build/check:size 全绿 | code-generator-js-ts |
| 2026-12-02 | 真机复验补修：通用 `textarea` 的 48px 最小高度撑破 28px 工具栏行，`.sendbar-input` 显式 `min-height: 0` | code-generator-js-ts |
| 2026-12-02 | 按 `RV-0014` R-001 至 R-006 整改：动作层用例、三处追溯、右键菜单改为注册表派生、输入区放行原生右键、工具栏常驻挂载不丢草稿、计划剩余判据回写 | code-generator-js-ts |
| 2026-12-02 | 按 OWNER 复验反馈补修：WebView2 默认右键菜单在应用内不可用，发送框右键改为应用内复制 / 剪切 / 粘贴 / 全选；`DD-0001` 升至 v1.9 | code-generator-js-ts |
| 2026-12-02 | 复验补修：展开输入区点选右键菜单时不再收回，菜单操作后焦点回交输入框 | code-generator-js-ts |
| 2026-12-02 | 按 `RV-0014` 复核记录 RR-01 修正菜单分组键：由 `actionId.split('.')[1]` 改为按 `view.dock-` / `view.toolbar-lock` 语义归组，分隔线恢复为三组；菜单派生抽到 `actions/toolbar-menu.ts` 并补 2 条用例 | code-generator-js-ts |
| 2026-12-02 | OWNER 确认 G4（`RV-0014` 复核 blocking 0、RR-01 已关闭）与 `DD-0001` v1.7 至 v1.9 的 G2（含 `D-004`）；任务关单待归档 | OWNER |

## 11 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |

## 12 已登记偏离与待确认项

| ID | 内容 | 处理 |
| --- | --- | --- |
| D-001 | `DD-0001` 4.3.5 原写「默认停靠顶部」，按 OWNER 2026-12-02 真机指令改为默认停靠底部，并同步变更记录 | 需 OWNER 在 G2 变更上确认 |
| D-002 | 展开浮层为本次新增交互，设计与测试要点原先没有；回写 4.3.5 后按新文本验收 | 需 OWNER 在 G2 变更上确认 |
| D-003 | 计划 `PU-021` 落点写 `web/src/shell/Toolbar.tsx`，设计 2.2 使用 `ToolbarHost.tsx`，本任务沿用设计命名 | 待评审确认 |
| D-004 | `RV-0014` R-004 建议放行 WebView2 原生右键菜单；实测应用内该菜单不可用，改为应用自己的复制 / 剪切 / 粘贴 / 全选四条（`DD-0001` v1.9 已回写） | 已接受（`RV-0014` 复核） |
