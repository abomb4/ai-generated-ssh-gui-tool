---
name: git-commit
description: "在本仓库执行 git 提交时使用：提交前门禁、只暂存本轮文件、按约定生成中文提交信息，并在提交后给出回执。OWNER 已授权 AI 直接做本地提交；push、tag、rebase、amend、reset 仍需单独授权。"
description_zh: "提交规范与提交前门禁"
description_en: "Commit conventions and pre-commit gates"
version: 1.0.0
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash
---

# 提交规范

## 1 适用范围

本仓库（LithTerm）里由 AI 发起的一切 `git commit`。OWNER 已明确授权 **本地提交**；下列操作仍需单独授权，不得自行执行：

- `git push`、`git tag`、`git rebase`、`git commit --amend`、`git reset`、`git checkout -- <path>`
- 修改 `git config`（用户名、邮箱、钩子、签名配置）
- `--no-verify` 跳过钩子；`git add -A` / `git add .`

## 2 提交前门禁

按改动面选择，全部通过才允许提交；没跑就是没验证，不得在提交信息里声称通过。

| 改动面 | 必跑命令 |
| --- | --- |
| `.harness/**` 任意资产 | `python .harness/scripts/harness-check.py` |
| 正式文档 `docs/**` | `python .harness/scripts/doc-lint.py <文档...>`（请 G1/G2 时加 `--gate`） |
| Rust | `cargo test -p <crate> -j 1 -- --test-threads=1`、`cargo clippy -p <crate> --all-targets -j 1 -- -D warnings`、`cargo fmt --all --check` |
| 前端 | `pnpm --dir web exec tsc --noEmit`、`pnpm --dir web test`、`pnpm --dir web lint`；涉及界面或依赖时加 `pnpm --dir web build` 与 `pnpm --dir web run check:size` |

本机口径：构建与测试一律 `-j 1`、`--test-threads=1`，否则会被沙箱终止（见任务卡 B-01）。`pnpm` 用 `npx --yes pnpm@10.34.9` 或 `corepack` 调起，保持锁文件版本。

## 3 只提交本轮内容

1. 先 `git status --short` 与 `git diff --stat`，逐项确认属于本任务范围。
2. 用显式路径暂存：`git add <文件1> <文件2>`；不提交他人未完成的改动。
3. 禁止提交构建与运行产物：`target/`、`web/dist/`、`web/node_modules/`、`.devdata/`、`*.log`、`*.bak`、`*.out`。发现它们出现在暂存区就撤出并补 `.gitignore`。
4. 代码与其留痕（`tasks/active/<TASK-ID>/` 的任务卡、工作日志、交接摘要）尽量同一次提交，保证「代码能对上任务」；纯留痕补记单独用 `docs(harness):` 提交。

## 4 提交信息格式

Conventional Commits，标题中文，正文中文；一条提交只讲一件事。

```text
<type>(<scope>): <一句话结论>

- <做了什么，为什么>
- <对接口 / 数据 / 行为的影响>
- <测试与门禁：跑了什么，结果如何>

Refs: TASK-0006/S3-05
```

### 4.1 type

| type | 用途 |
| --- | --- |
| `feat` | 新增能力或可见行为 |
| `fix` | 修缺陷、修错误语义 |
| `refactor` | 不改行为的结构调整 |
| `test` | 只补或改用例 |
| `docs` | 正式文档、任务留痕、知识库 |
| `build` | 依赖、打包、工具链 |
| `chore` | 资产维护、脚本、格式 |

### 4.2 scope

取最贴近的模块名，小写、单数：

`session`、`ssh`、`config`、`credential`、`prefs`、`ipc`、`web`、`app`、`harness`、`docs`、`deps`。

跨模块的提交选主要模块，不要堆多个 scope；确需两个时用 `session,ssh`（最多两个）。

### 4.3 标题

- 动词开头，写结论不写动作清单，例如「落地 S3-05 终端视图与输出通道消费」。
- 不超过 60 个字符（含 type 与 scope），不加句号，不加 emoji。
- 禁止 `update`、`fix bug`、`修改代码`、`wip` 这类无信息标题。

### 4.4 正文

- 每条以 `- ` 开头，3 至 8 条；一屏能看完，不贴日志、不贴代码。
- 写「做了什么 + 为什么」，影响面（接口、数据、行为、兼容性）单独成条。
- 最后一条固定写测试与门禁：跑了哪些命令、结果如何；跳过要写原因。
- 破坏性变更用 `BREAKING CHANGE:` 起一段，说明影响与迁移办法。
- 引用任务用页脚 `Refs: TASK-0006/S3-05`；引用设计与需求写 `DD-0001 4.3.3` 这类编号，不写「第 N 节」。

### 4.5 示例

```text
feat(session): 落地 S3-04 会话命令、事件与输出通道

- 新增 session/actor.rs：一会话一任务，命令邮箱串行，三路 select 驱动相位
- 新增 ipc/session.rs：12 条命令、4 个事件，每会话一个 Channel 输出
- 新增 config/effective.rs：连接值 → 全局 → 内置默认的有效值解析
- 测试：核心层 169 条、宿主层 25 条、clippy 与 fmt 全绿

Refs: TASK-0006/S3-04
```

```text
fix(ssh): 主机密钥变更时保留阻断语义

- 判定改为整串比较，避免截断前缀被误判为同一密钥
- 变更与吊销分别返回 E-HOST-002 与 E-HOST-003
- 测试：ssh 组 42 条通过

Refs: TASK-0006/S3-02
```

## 5 执行步骤

1. 读改动面：`git status --short`、`git diff --stat`。
2. 按上表跑门禁，失败就先修；不修完不提交。
3. 显式 `git add` 本轮文件。
4. 提交信息先写成 **UTF-8 无 BOM** 的临时文件，再 `git commit -F <文件>`，提交后删除临时文件；不要用多个 `-m` 拼，也不要用 PowerShell here-string 直接管道给 `git commit -F -`——管道会带 BOM，标题首字符被污染。
5. 回执：贴 `git log --oneline -1` 与 `git status --short`；若仍有未提交改动，说明为什么留着。

## 6 跨工具兼容

- CodeBuddy / Claude / WorkBuddy 直接读取本文件（`.workbuddy/skills`、`.claude/skills` 是指向 `.harness/skills` 的链接，唯一副本在这里）。
- Codex 只读 `AGENTS.md`；其「工作规范」里有一条「提交有规」指向本文件，内容冲突时以本文件为准。
- 任何工具都不得改写本文件之外的提交规范副本；要改规则就改这里。
