#!/usr/bin/env python3
"""doc-lint 自测：从模板生成合规样例，再逐条注入缺陷，确认规则真的能拦住。

模板改了、规则改了，就跑一遍，避免校验静默失效。

用法:
    python .harness/scripts/tests/doc_lint_selftest.py

退出码: 0 全部通过；1 有用例失败。
"""

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TEMPLATES = ROOT / '.harness' / 'templates'
DOC_LINT = ROOT / '.harness' / 'scripts' / 'doc-lint.py'

FRONTMATTER = """---
template_version: 1.0
doc_id: {doc_id}
doc_type: {doc_type}
{extra}stage: {stage}
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0001"]
owner: {owner}
source: ["用户原文"]
version: 1.0
updated: 2026-11-18
author: AI
confirmed_by: OWNER
confirmed_commit: a1b2c3d
confirmed_at: 2026-11-18 15:00
---
"""


def strip_comments(text):
    return re.sub(r'<!--.*?-->', '', text, flags=re.S)


# 模板里的尖括号占位符是给人看的提示，基准样例要模拟「已填写完成」的文档，
# 故在此统一替换成具体值；占位符检查本身由 CTX-001 的负向用例单独覆盖。
PLACEHOLDER_VALUES = {
    '<输入>': '给定目录路径',
    '<动作>': '展开节点',
    '<结果>': '渲染出树',
    '<系统>': '本工具',
    '<日期>': '2026-11-18',
}


def resolve_placeholder(cell):
    for placeholder, value in PLACEHOLDER_VALUES.items():
        cell = cell.replace(placeholder, value)
    return cell


def fill_tables(text):
    """空行丢弃，其余空单元格补「已确定」，让表格成为「写完」的样子。"""
    out = []
    for line in text.splitlines():
        if not line.lstrip().startswith('|'):
            out.append(line)
            continue
        cells = [cell.strip() for cell in line.strip().strip('|').split('|')]
        if all(set(cell) <= set('-: ') for cell in cells if cell) and any(cells):
            out.append(line)
            continue
        if not any(cells):
            continue
        cells = [cell or '已确定' for cell in cells]
        cells = [resolve_placeholder(cell) for cell in cells]
        out.append('| ' + ' | '.join(cells) + ' |')
    return '\n'.join(out)


def fill_body(text):
    text = re.sub(r'\{\{[^}]*\}\}', '终端目录树渲染', text)
    text = re.sub(r'^-\s*$', '- 已确定', text, flags=re.M)
    text = text.replace('- [ ]', '- [x]')
    return text


def pad_empty_sections(text):
    """给没有正文的章节补「不适用」，模拟作者已声明不涉及。"""
    out, buffer, inside = [], [], False
    for line in text.splitlines():
        if re.match(r'^#{2,3}\s', line):
            if inside:
                out.extend(buffer)
                if not any(item.lstrip().startswith('|') for item in buffer if item.strip()):
                    out.extend(['', '不适用：聚焦主链路，本节不涉及。'])
            inside, buffer = True, []
            out.append(line)
        elif inside:
            buffer.append(line)
        else:
            out.append(line)
    if inside:
        out.extend(buffer)
    return '\n'.join(out)


def add_rows(text, section, rows):
    lines = text.splitlines()
    start = next(index for index, line in enumerate(lines)
                 if line.startswith('##') and section in line)
    index = start
    while not lines[index].lstrip().startswith('|'):
        index += 1
    while index < len(lines) and lines[index].lstrip().startswith('|'):
        index += 1
    lines[index:index] = rows
    return '\n'.join(lines)


def build(template, front, extra=()):
    text = (TEMPLATES / template).read_text(encoding='utf-8')
    body = strip_comments(text.split('---', 2)[2])
    body = pad_empty_sections(fill_body(fill_tables(body)))
    for section, rows in extra:
        body = add_rows(body, section, rows)
    return front + body


def write_fixtures(target):
    target.mkdir(parents=True, exist_ok=True)
    requirements = build('101-requirements.md', FRONTMATTER.format(
        doc_id='REQ-0001', doc_type='requirements', extra='', stage='S1', owner='requirements-analyst'),
        [('功能需求', [
            '| FR-002 | 支持折叠节点 | P1 | 给定节点，执行折叠，应得到隐藏子树 | SC-001 | 用户原文 | 已确认 |',
            '| FR-003 | 支持键盘导航 | P2 | 给定焦点，执行方向键，应得到选中节点 | SC-001 | 用户原文 | 已确认 |'])])
    requirements = requirements.replace('| open |', '| closed |')   # 门禁前问题应已结清
    architecture = build('102-architecture-design.md', FRONTMATTER.format(
        doc_id='ARCH-0001', doc_type='design', stage='S2', owner='design-writer',
        extra='design_level: architecture\nbased_on: ["REQ-0001"]\n'),
        [('需求追溯', ['| FR-002 | CMP-001 | 由渲染器承载 |', '| FR-003 | CMP-001 | 由渲染器承载 |'])])
    module = build('103-implementation-design.md', FRONTMATTER.format(
        doc_id='MOD-0001-01', doc_type='design', stage='S2', owner='design-writer',
        extra='design_level: implementation\nbased_on: ["ARCH-0001"]\ncomponent_id: CMP-001\nmodule_name: 渲染器\n'),
        [('实现设计', ['本切片承载组件 CMP-001，覆盖渲染器的树构建。']),
         ('错误码与配置', ['| E-1001 | 路径不存在 | 检查输入路径 |']),
         ('接口契约', ['| API-002 | render(path) -> Tree | path | Tree | E-1001 | 是 | 幂等 |'])])
    files = {'requirements.md': requirements,
             'architecture-design.md': architecture,
             'implementation-design.md': module}
    for name, content in files.items():
        (target / name).write_text(content, encoding='utf-8')


def replace(text, old, new):
    assert old in text, f'用例构造失败，找不到待替换内容：{old[:40]}'
    return text.replace(old, new, 1)


def drop_section(text, title):
    out, skipping = [], False
    for line in text.splitlines(True):
        if re.match(r'^##\s', line):
            skipping = title in line
        if not skipping:
            out.append(line)
    return ''.join(out)


# (用例名, 期望规则, 目标文件, 变形函数)
CASES = [
    ('缺少章节', 'SEC-001', 'requirements.md', lambda t: drop_section(t, '数据需求')),
    ('表格列不符', 'TBL-001', 'requirements.md', lambda t: replace(
        t, '| ID | 需求描述 | 优先级 | 验收标准 | 关联场景 | 来源 | 状态 |',
        '| ID | 需求描述 | 优先级 | 验收标准 | 关联场景 | 状态 |')),
    ('单元格为空', 'TBL-002', 'requirements.md', lambda t: replace(
        t, '| FR-002 | 支持折叠节点 | P1 |', '| FR-002 |  | P1 |')),
    ('ID 重复', 'ID-002', 'requirements.md', lambda t: replace(
        t, '| FR-003 | 支持键盘导航', '| FR-002 | 支持键盘导航')),
    ('ID 格式错', 'ID-001', 'requirements.md', lambda t: replace(
        t, '| FR-002 | 支持折叠节点', '| FR-2 | 支持折叠节点')),
    ('ID 跳号', 'ID-003', 'requirements.md', lambda t: replace(
        t, '| FR-003 | 支持键盘导航', '| FR-005 | 支持键盘导航')),
    ('悬空引用', 'REF-001', 'requirements.md', lambda t: replace(
        t, '| SC-001 | 用户原文 | 已确认 |', '| SC-009 | 用户原文 | 已确认 |')),
    ('残留占位符', 'CTX-001', 'requirements.md', lambda t: replace(
        t, '| FR-002 | 支持折叠节点 |', '| FR-002 | 支持折叠节点 {{待定}} |')),
    ('模糊表述', 'CTX-002', 'requirements.md', lambda t: replace(
        t, '| FR-002 | 支持折叠节点 |', '| FR-002 | 尽快支持折叠节点 |')),
    ('自检未勾选', 'CHK-001', 'architecture-design.md', lambda t: replace(
        t, '- [x] 每个组件都有 CMP ID', '- [ ] 每个组件都有 CMP ID')),
    ('门禁状态未确认', 'DOC-002', 'requirements.md', lambda t: replace(
        t, 'status: confirmed', 'status: draft')),
    ('干系人写了姓名', 'DOC-001', 'requirements.md', lambda t: replace(
        t, 'stakeholder: OWNER', 'stakeholder: 张三')),
    ('架构漏追溯', 'GRP-001', 'architecture-design.md', lambda t: replace(
        t, '| FR-003 | CMP-001 | 由渲染器承载 |\n', '')),
    ('组件 ID 不存在', 'GRP-002', 'implementation-design.md', lambda t: replace(
        t, '本切片承载组件 CMP-001', '本切片承载组件 CMP-009')),
    ('错误码未登记', 'GRP-004', 'implementation-design.md', lambda t: replace(
        t, '| API-002 | render(path) -> Tree | path | Tree | E-1001 | 是 |',
           '| API-002 | render(path) -> Tree | path | Tree | E-9999 | 是 |')),
]


def run_lint(work):
    paths = [str(work / name) for name in ('requirements.md', 'architecture-design.md', 'implementation-design.md')]
    result = subprocess.run([sys.executable, str(DOC_LINT), *paths, '--gate'],
                            capture_output=True, text=True, encoding='utf-8', errors='replace')
    return result.returncode, result.stdout + result.stderr


def main():
    failures = 0
    with tempfile.TemporaryDirectory() as tmp:
        baseline = Path(tmp) / 'baseline'
        write_fixtures(baseline)
        code, output = run_lint(baseline)
        if code != 0:
            print('基准样例未通过，先修模板或规则：')
            print(output)
            return 1
        print('[基准] 合规样例 0 error')

        for name, expect, target, mutate in CASES:
            work = Path(tmp) / 'case'
            shutil.rmtree(work, ignore_errors=True)
            shutil.copytree(baseline, work)
            path = work / target
            path.write_text(mutate(path.read_text(encoding='utf-8')), encoding='utf-8')
            code, output = run_lint(work)
            passed = code == 1 and expect in output
            if not passed:
                failures += 1
                print(f'[FAIL] {name}：期望 {expect} 命中且退出码 1')
                print(output.strip()[:400])
            else:
                print(f'[ OK ] {name} → {expect}')

    total = len(CASES) + 1
    print(f'\n{total - failures}/{total} 通过')
    return 0 if failures == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
