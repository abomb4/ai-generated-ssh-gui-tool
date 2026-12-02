#!/usr/bin/env python3
"""audit 校验自测：注入缺陷，验证 harness-check 的审核检查项真的会命中。

用法：python .harness/scripts/tests/audit_check_selftest.py
退出码：0 全部命中；1 有规则未命中。
"""

import importlib.util
import sys
import tempfile
from pathlib import Path

module_path = Path(__file__).resolve().parents[1] / "harness-check.py"
spec = importlib.util.spec_from_file_location("harness_check", module_path)
hc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hc)

MANIFEST = {
    "status_conventions": {
        "audit": ["draft", "review", "remediation", "closed"]
    }
}

FRONTMATTER = """---
template_version: 1.0
audit_id: AU-0001
doc_type: audit
date: 2026-12-02
status: review
stakeholder: OWNER
scope: [".harness/workflow"]
auditor: harness-auditor
version: 1.0
updated: 2026-12-02
---
"""

BODY = "\n".join(
    f"## {index} {section}\n内容" for index, section in enumerate(hc.AUDIT_SECTIONS, 1)
)

INDEX = """| 审核 ID | 日期 | 文档 | 审核对象 | 结论 | 整改状态 | 更新 |
| --- | --- | --- | --- | --- | --- | --- |
| AU-0001 | 2026-12-02 | `2026-12-02-sample.md` | x | y | z | w |
"""


def collect(files, index=INDEX):
    """在临时目录构造 audit 资产，返回校验发现的错误列表。"""
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "INDEX.md").write_text(index, encoding="utf-8")
        for name, text in files.items():
            (root / name).write_text(text, encoding="utf-8")
        hc.AUDIT_DIR = root
        hc.errors.clear()
        hc.check_audits(MANIFEST)
        return list(hc.errors)


def check_path_case(reference, create_target=False):
    """在临时仓库注入一条 docs/ 引用，检查悬空路径是否被捕获。"""
    original = (hc.ROOT, hc.HARNESS, hc.DOCS, hc.TEMP_DIR)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        harness = root / '.harness'
        docs = root / 'docs'
        (harness / 'workflow').mkdir(parents=True)
        docs.mkdir()
        (harness / 'workflow' / 'coding.md').write_text(f'引用 `{reference}`', encoding='utf-8')
        if create_target:
            (docs / Path(reference).name.replace('*', 'x')).write_text('ok', encoding='utf-8')
        hc.ROOT, hc.HARNESS, hc.DOCS, hc.TEMP_DIR = root, harness, docs, harness / 'tmp'
        hc.errors.clear()
        hc.check_doc_paths()
        errors = list(hc.errors)
    (hc.ROOT, hc.HARNESS, hc.DOCS, hc.TEMP_DIR) = original
    return errors


def check_task_mode_case(mode, files):
    """构造不同模式任务目录，检查 harness-check 按 mode 决定必备文件。"""
    original = (hc.ROOT, hc.HARNESS, hc.TEMP_DIR)
    manifest = {
        'task_modes': {
            'default': 'full',
            'values': ['lite', 'full'],
            'full': {'required_files': ['task.md', 'handoff-context.md', 'work-log.md']},
            'lite': {'required_files': ['task.md']},
        }
    }
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        harness = root / '.harness'
        task_dir = harness / 'tasks' / 'active' / 'TASK-0001'
        task_dir.mkdir(parents=True)
        index = harness / 'tasks' / 'INDEX.md'
        index.write_text('| TASK | 标题 | 状态 |\n| --- | --- | --- |\n| TASK-0001 | x | in_progress |\n', encoding='utf-8')
        card = (
            '---\ndoc_id: TASK-0001\nmode: ' + mode + '\n---\n'
            '# 任务\n## 模式判定\n判定：测试用\n## 任务分解\n- x\n'
        )
        (task_dir / 'task.md').write_text(card, encoding='utf-8')
        for name in files:
            (task_dir / name).write_text('内容', encoding='utf-8')
        hc.ROOT, hc.HARNESS, hc.TEMP_DIR = root, harness, harness / 'tmp'
        hc.errors.clear()
        hc.check_tasks(manifest)
        errors = list(hc.errors)
    (hc.ROOT, hc.HARNESS, hc.TEMP_DIR) = original
    return errors


def main():
    good = FRONTMATTER + "\n# 标题\n" + BODY
    other = good.replace("AU-0001", "AU-0002")
    cases = [
        ("合规样本", {}, {"2026-12-02-sample.md": good}, 0),
        ("文件名不合规", {}, {"sample.md": good}, 1),
        ("audit_id 格式错误", {}, {"2026-12-02-sample.md": good.replace("AU-0001", "BAD-1")}, 1),
        ("文件名日期与 frontmatter 不一致", {}, {"2026-12-03-sample.md": good}, 1),
        ("缺少固定章节", {}, {"2026-12-02-sample.md": FRONTMATTER + "\n# 标题\n"}, 1),
        (
            "报告未登记索引",
            {},
            {"2026-12-02-sample.md": good, "2026-12-02-other.md": other},
            1,
        ),
        ("索引登记的文件不存在", {}, {}, 1),
    ]

    failed = 0
    for label, _, files, minimum in cases:
        errors = collect(files)
        if len(errors) < minimum:
            print(f"FAIL {label}：期望至少 {minimum} 个 error，实际 {len(errors)}")
            failed += 1
        else:
            print(f"PASS {label}：{len(errors)} 个 error")

    path_cases = [
        ("悬空路径被捕获", 'docs/03-ghost-design.md', False, True),
        ("通配符无匹配被捕获", 'docs/03-module-design-*.md', False, True),
        ("已落地路径不误报", 'docs/03-implementation-design.md', True, False),
    ]
    for label, ref, create_target, expect_error in path_cases:
        errors = check_path_case(ref, create_target)
        hit = bool(errors)
        if hit != expect_error:
            print(f"FAIL {label}：期望 error={expect_error}，实际 {len(errors)} 个")
            failed += 1
        else:
            print(f"PASS {label}：{len(errors)} 个 error")

    mode_cases = [
        ("full 缺交接文件被捕获", 'full', [], True),
        ("full 三件齐全不误报", 'full', ['handoff-context.md', 'work-log.md'], False),
        ("lite 单文件不误报", 'lite', [], False),
    ]
    for label, mode, files, expect_error in mode_cases:
        errors = check_task_mode_case(mode, files)
        hit = any('缺少' in item for item in errors)
        if hit != expect_error:
            print(f"FAIL {label}：期望缺文件 error={expect_error}，实际 {len(errors)} 个")
            failed += 1
        else:
            print(f"PASS {label}：{len(errors)} 个 error")

    if failed:
        print(f"\n自测未通过：{failed} 项规则未命中")
        sys.exit(1)
    print(f"\n自测通过：{len(cases) + len(path_cases) + len(mode_cases)} 项全部命中")


if __name__ == "__main__":
    main()
