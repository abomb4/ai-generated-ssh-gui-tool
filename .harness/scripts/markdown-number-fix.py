#!/usr/bin/env python3
"""统一重排 Markdown 标题编号。章节编号只由本脚本生成，AI 不得手写。

用法:
    python .harness/scripts/markdown-number-fix.py <file.md> [--no-backup] [--check]

规则:
    - YAML frontmatter（文件首部 --- 之间）完全跳过，不参与编号
    - # 标题      不编号，但其后子标题编号从 1 重新开始
    - ## 标题     一级编号  1, 2, 3 ...
    - ### 标题    二级编号  1.1, 1.2, 2.1 ...
    - #### 标题   三级编号  1.1.1 ...
    - 以 ID 开头的标题（D-001 / ADR-001 / MOD-0001-01 / R-001 ...）只计数不编号，
      保证 ID 始终位于标题行首，便于机器解析
    - 代码块（``` 围栏）内内容原样保留
    - 孤立层级（如缺上级 ## 的 ###）不编号并输出 warning，交作者修正结构
    - 幂等：重复运行结果不变
    - 输出统一 LF 换行，不随平台变化（仓库约定：文本文件全部 LF）
"""

import argparse
import os
import re
import shutil
import sys

MAX_LEVEL = 4
# 标题以 ID 开头时保持原样、不插编号：D-001 / ADR-001 / MOD-0001-01 / TASK-0001
ID_HEADING_RE = re.compile(r'^([A-Z]{1,5}-\d|TASK-\d)')
NUMBERED_HEADING_RE = re.compile(r'^(#{1,4})\s+(\d+(?:\.\d+)*)\s+(.+)$')
UNNUMBERED_HEADING_RE = re.compile(r'^(#{1,4})\s+(.+)$')


def split_frontmatter(lines):
    """返回 (frontmatter_lines, body_lines)：首个 --- 到第二个 --- 之间为 frontmatter。"""
    if not lines or lines[0].strip() != '---':
        return [], lines
    for index in range(1, len(lines)):
        if lines[index].strip() == '---':
            return lines[:index + 1], lines[index + 1:]
    return [], lines


def fix_numbers(lines, warnings):
    counters = [0] * MAX_LEVEL
    result = []
    in_code_block = False

    for line in lines:
        ends_with_newline = line.endswith('\n') or line.endswith('\r')
        clean_line = line.rstrip('\n\r')
        stripped = clean_line.strip()

        if stripped.startswith('```'):
            in_code_block = not in_code_block
            result.append(line)
            continue
        if in_code_block:
            result.append(line)
            continue

        numbered = NUMBERED_HEADING_RE.match(clean_line)
        match = numbered or UNNUMBERED_HEADING_RE.match(clean_line)
        if not match:
            result.append(line)
            continue

        hashes = match.group(1)
        title = match.group(3) if numbered else match.group(2)
        level = len(hashes)

        counters[level - 1] += 1
        for index in range(level, MAX_LEVEL):
            counters[index] = 0

        # # 标题与 ID 标题不加编号，但计数已更新，保证同级后续编号连续
        if level == 1 or ID_HEADING_RE.match(title.strip()):
            result.append(clean_line + ('\n' if ends_with_newline else ''))
            continue

        parts = [str(counters[index]) for index in range(1, level)]
        if '0' in parts:
            warnings.append(f'孤立层级，已跳过编号: {clean_line}')
            result.append(clean_line + ('\n' if ends_with_newline else ''))
            continue

        result.append(f'{hashes} {".".join(parts)} {title}' + ('\n' if ends_with_newline else ''))

    return result


def main():
    parser = argparse.ArgumentParser(description='统一重排 Markdown 标题编号')
    parser.add_argument('file', help='要处理的 Markdown 文件路径')
    parser.add_argument('--no-backup', action='store_true', help='不创建 .bak 备份')
    parser.add_argument('--check', action='store_true', help='只检查是否需要重排，不写文件')
    args = parser.parse_args()

    path = args.file
    if not os.path.isfile(path):
        print(f'错误: 文件不存在: {path}', file=sys.stderr)
        sys.exit(1)

    with open(path, 'r', encoding='utf-8') as handle:
        lines = handle.readlines()

    frontmatter, body = split_frontmatter(lines)
    warnings = []
    fixed_body = fix_numbers(body, warnings)

    for warning in warnings:
        print(f'warning: {warning}', file=sys.stderr)

    if frontmatter + fixed_body == lines:
        print(f'无需修改: {path}')
        return

    if args.check:
        print(f'需要重排编号: {path}', file=sys.stderr)
        sys.exit(2)

    if not args.no_backup:
        backup = path + '.bak'
        if os.path.exists(backup):
            print(f'提示: 覆盖已有备份: {backup}', file=sys.stderr)
        shutil.copy2(path, backup)

    # newline='\n' 强制写 LF：Windows 下默认会把 \n 翻译成 \r\n，破坏仓库的 LF 约定
    with open(path, 'w', encoding='utf-8', newline='\n') as handle:
        handle.writelines(frontmatter + fixed_body)

    print(f'标题编号已重排: {path}')


if __name__ == '__main__':
    main()
