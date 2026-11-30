#!/usr/bin/env python3
"""plan-edit 自测：正常变更序列、非法输入与文档缺陷的负例。

覆盖：开工、进度、关单、新增单元、台账收口、空态说明双向、--dry-run 不写文件，
以及 check 对计数漂移、编号跳号、单元重复、缺列、必填单元格为空、跨状态复用任务号
报出具体条目并以 1 退出。

Ref: TASK-0019（实现计划文档的结构化编辑脚本）

用法:
    python .harness/scripts/tests/plan_edit_selftest.py

退出码: 0 全部通过；1 有用例失败。
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = ROOT / '.harness' / 'scripts' / 'plan-edit.py'
SOURCE = ROOT / 'docs' / '04-implementation-plan.md'
DOC_LINT = ROOT / '.harness' / 'scripts' / 'doc-lint.py'
DATE = '2026-11-27'
NUMBER_PREFIX_RE = re.compile(r'^\d+(?:\.\d+)*\s+')
HEADING_RE = re.compile(r'^(#{1,6})\s+(.*?)\s*$')
SEPARATOR_CELL_RE = re.compile(r'^[-: ]+$')
PU_RE = re.compile(r'PU-\d{3}')
NOTE_PREFIX = '当前无进行中单元'

failures = []


def run(plan, *args, expect=0, date=DATE):
    command = [sys.executable, str(SCRIPT), *args, '--plan', str(plan)]
    if '--date' not in args:
        command += ['--date', date]
    env = dict(os.environ, PYTHONIOENCODING='utf-8')
    result = subprocess.run(command, capture_output=True, text=True, encoding='utf-8',
                            errors='replace', env=env)
    if result.returncode != expect:
        raise AssertionError(f'命令 {" ".join(args)} 退出码 {result.returncode}，期望 {expect}\n'
                             f'{result.stdout}\n{result.stderr}')
    return result


def check(condition, message):
    if condition:
        print(f'[ OK ] {message}')
        return
    failures.append(message)
    print(f'[FAIL] {message}')


def section_range(lines, title):
    start = None
    level = 0
    for index, line in enumerate(lines):
        match = HEADING_RE.match(line)
        if not match:
            continue
        current_level = len(match.group(1))
        current = NUMBER_PREFIX_RE.sub('', match.group(2)).strip()
        if start is None:
            if current == title:
                start = index + 1
                level = current_level
            continue
        if current_level <= level:
            return start, index
    if start is None:
        raise AssertionError(f'找不到章节「{title}」')
    return start, len(lines)


def split_cells(line):
    return [cell.strip() for cell in line.strip().strip('|').split('|')]


def table_block(text, title):
    """返回 (表头行号, 表头, [(行号, 单元格)])。"""
    lines = text.splitlines()
    start, end = section_range(lines, title)
    index = start
    while index < end and not lines[index].lstrip().startswith('|'):
        index += 1
    if index >= end:
        raise AssertionError(f'章节「{title}」没有表格')
    header = split_cells(lines[index])
    rows = []
    cursor = index + 2
    while cursor < end and lines[cursor].lstrip().startswith('|'):
        cells = split_cells(lines[cursor])
        rows.append((cursor, cells))
        cursor += 1
    return index, header, rows


def rows(text, title):
    return [cells for _, cells in table_block(text, title)[2]]


def row_for(text, title, key):
    for cells in rows(text, title):
        if cells and cells[0].strip('`') == key:
            return cells
    return None


def overview(text, label):
    for cells in rows(text, '进度总览'):
        if cells[0] == label:
            return cells
    return None


def all_units(text):
    result = []
    for title in ('已完成', '进行中', '待开始'):
        for cells in rows(text, title):
            if cells and PU_RE.fullmatch(cells[0]):
                result.append((title, cells))
    return result


def max_pu(text):
    numbers = [int(cells[0].split('-')[1]) for _, cells in all_units(text)]
    if not numbers:
        raise AssertionError('三态表中没有任何单元')
    return max(numbers)


def version(text):
    match = re.search(r'^version:\s*(\S+)$', text, re.MULTILINE)
    return match.group(1) if match else ''


def note_positions(text):
    lines = text.splitlines()
    start, end = section_range(lines, '进行中')
    return [index for index in range(start, end) if lines[index].startswith(NOTE_PREFIX)]


def set_cell(text, title, key, column, value):
    """按表头列名改写某行单元格，返回新文本。"""
    header_index, header, row_list = table_block(text, title)
    if column not in header:
        raise AssertionError(f'表格没有列「{column}」')
    position = header.index(column)
    for line_index, cells in row_list:
        if cells and cells[0].strip('`') == key:
            cells[position] = value
            lines = text.splitlines()
            lines[line_index] = '| ' + ' | '.join(cells) + ' |'
            return '\n'.join(lines) + '\n'
    raise AssertionError(f'「{title}」找不到 {key}')


def drop_last_cell(text, title, key):
    header_index, header, row_list = table_block(text, title)
    for line_index, cells in row_list:
        if cells and cells[0].strip('`') == key:
            lines = text.splitlines()
            lines[line_index] = '| ' + ' | '.join(cells[:-1]) + ' |'
            return '\n'.join(lines) + '\n'
    raise AssertionError(f'「{title}」找不到 {key}')


def broken_case(plan_source, name, mutate, needle):
    """在独立副本上注入缺陷，断言 check 以 1 退出且报出指定条目。"""
    target = plan_source.parent / f'case-{name}.md'
    shutil.copyfile(plan_source, target)
    text = target.read_text(encoding='utf-8')
    target.write_text(mutate(text), encoding='utf-8', newline='\n')
    result = run(target, 'check', expect=1)
    output = result.stdout + result.stderr
    check(needle in output, f'负例「{name}」被 check 拦下（含「{needle}」）')
    return target


def main():
    if not SOURCE.is_file():
        print(f'源文档不存在：{SOURCE}')
        return 1
    work = Path(tempfile.mkdtemp(prefix='plan-edit-selftest-'))
    plan = work / 'plan.md'
    try:
        shutil.copyfile(SOURCE, plan)
        text = plan.read_text(encoding='utf-8')

        # 先把副本的进行中清空，让空态说明的两种方向都能被确定地覆盖
        for title, cells in all_units(text):
            if title == '进行中':
                run(plan, 'finish', '--unit', cells[0], '--delivery', '自测清场', '--evidence', '自测清场')
        text = plan.read_text(encoding='utf-8')
        check(not rows(text, '进行中'), '副本进行中表已清空')
        notes = note_positions(text)
        check(len(notes) == 1, '进行中清空后空态说明恰好一条')
        pending = rows(text, '待开始')[0][0]
        check(notes and pending in text.splitlines()[notes[0]], '空态说明按标题名引用待开始表并给出下一单元')
        lines = text.splitlines()
        has_blank_around = (notes and lines[notes[0] - 1].strip() == ''
                            and notes[0] + 1 < len(lines) and lines[notes[0] + 1].strip() == '')
        check(has_blank_around, '空态说明前后各一个空行')

        run(plan, 'sync')
        run(plan, 'check')
        text = plan.read_text(encoding='utf-8')
        check(True, 'sync 后 check 通过（派生段落与单元表一致）')

        target = rows(text, '待开始')[0][0]
        slice_name = row_for(text, '待开始', target)[1]
        before = overview(text, slice_name)
        baseline_version = version(text)
        baseline_max = max_pu(text)

        run(plan, 'start', '--unit', target, '--task', 'TASK-0099')
        text = plan.read_text(encoding='utf-8')
        doing = row_for(text, '进行中', target)
        check(doing is not None, f'{target} 移入进行中')
        check(doing is not None and 'TASK-0099' in doing[2], '进行中行登记指定任务编号')
        check(row_for(text, '待开始', target) is None, f'{target} 已从待开始移除')
        check(not note_positions(text), '有进行中单元时移除空态说明')
        after = overview(text, slice_name)
        check(after[4] == str(int(before[4]) + 1) and after[5] == str(int(before[5]) - 1),
              '进度总览：该切片进行中 +1、待开始 -1')
        check(any('开工' in cells[2] for cells in rows(text, '变更记录')), '变更记录追加开工行')

        run(plan, 'progress', '--unit', target, '--next', '接自测')
        text = plan.read_text(encoding='utf-8')
        doing = row_for(text, '进行中', target)
        check(doing is not None and doing[5] == '接自测', 'progress 只改指定字段')
        check(any('更新进度' in cells[2] for cells in rows(text, '变更记录')), '变更记录追加进度行')

        run(plan, 'finish', '--unit', target, '--delivery', '自测交付', '--evidence', '自测证据')
        text = plan.read_text(encoding='utf-8')
        done = row_for(text, '已完成', target)
        check(done is not None and done[3] == '自测交付' and done[4] == '自测证据',
              f'{target} 移入已完成并带交付与证据')
        check(row_for(text, '进行中', target) is None, '进行中表已清空该单元')
        notes = note_positions(text)
        check(len(notes) == 1, '进行中清空后补回空态说明')

        run(plan, 'add-unit', '--slice', slice_name, '--goal', '自测新单元',
            '--criteria', '自测判据', '--paths', 'web/src/selftest.ts')
        text = plan.read_text(encoding='utf-8')
        new_unit = f'PU-{baseline_max + 1:03d}'
        check(row_for(text, '待开始', new_unit) is not None, f'新增单元取号 {new_unit}')
        check(overview(text, slice_name)[2] == str(int(before[2]) + 1), '新增单元后该切片单元数 +1')
        check(version(text) != baseline_version, f'新增单元为结构性调整，版本升到 {version(text)}')

        run(plan, 'leftover-add', '--item', '自测遗留', '--source', '自测用例',
            '--current', '未处理', '--owner', new_unit)
        run(plan, 'leftover-close', '--item', '自测遗留', '--status', '已关闭')
        text = plan.read_text(encoding='utf-8')
        leftover = [cells for cells in rows(text, '遗留与缺口台账') if cells[0] == '自测遗留']
        check(len(leftover) == 1 and leftover[0][4] == '已关闭', '遗留登记后可按名称收口')

        run(plan, 'leftover-add', '--item', '自测遗留', '--source', '自测用例',
            '--current', '重新登记', '--owner', new_unit)
        run(plan, 'leftover-remove', '--item', '自测遗留', '--status', '已关闭')
        text = plan.read_text(encoding='utf-8')
        leftover = [cells for cells in rows(text, '遗留与缺口台账') if cells[0] == '自测遗留']
        check(len(leftover) == 1 and leftover[0][4] != '已关闭', '同名多条时按状态删除指定的一条')
        result = run(plan, 'leftover-remove', '--item', '不存在的遗留', '--status', '已关闭',
                     expect=1)
        check('找不到' in (result.stderr + result.stdout), '删除不存在的遗留明确报错')

        snapshot = plan.read_bytes()
        result = run(plan, 'start', '--unit', done[0], '--task', 'TASK-0098', expect=1)
        check('不在待开始表' in (result.stderr + result.stdout), '非法开工明确报错')
        result = run(plan, 'start', '--unit', new_unit, '--task', 'TASK-0099', expect=1)
        check('占用' in (result.stderr + result.stdout), '复用已占用的任务编号被拒绝')
        check(plan.read_bytes() == snapshot, '失败路径不写文件')

        result = run(plan, 'start', '--unit', new_unit, '--task', 'TASK-0098', '--dry-run')
        check('dry-run' in result.stdout, '--dry-run 明确提示未写入')
        check(plan.read_bytes() == snapshot, '--dry-run 不写文件')

        result = run(plan, 'start', '--unit', new_unit, '--task', 'TASK-0098',
                     '--date', '2026-13-99', expect=1)
        check('--date' in result.stderr, '非法日期被拒绝')
        check(plan.read_bytes() == snapshot, '非法日期不写文件')

        run(plan, 'check')
        env = dict(os.environ, PYTHONIOENCODING='utf-8')
        lint = subprocess.run([sys.executable, str(DOC_LINT), str(plan)],
                              capture_output=True, text=True, encoding='utf-8',
                              errors='replace', env=env)
        check(lint.returncode == 0, 'doc-lint 对编辑后的计划文档 0 error')
        if lint.returncode != 0:
            print(lint.stdout[-1000:])

        # 负例：每条都在独立副本上注入，避免互相污染
        first_done = rows(text, '已完成')[0][0]
        first_todo = rows(text, '待开始')[0][0]
        broken_case(plan, 'done-task', lambda body: set_cell(body, '已完成', first_done, '承载任务', '—'),
                    '承载任务')
        broken_case(plan, 'done-evidence',
                    lambda body: set_cell(body, '已完成', first_done, '验证证据', ''), '验证证据')
        broken_case(plan, 'todo-criteria',
                    lambda body: set_cell(body, '待开始', first_todo, '验收判据', ''), '验收判据')
        broken_case(plan, 'todo-deps',
                    lambda body: set_cell(body, '待开始', first_todo, '依赖', ''), '依赖')
        broken_case(plan, 'missing-column', lambda body: drop_last_cell(body, '待开始', first_todo), '列数')
        broken_case(plan, 'overview-drift', lambda body: set_cell(
            body, '进度总览', rows(body, '进度总览')[0][0], '已完成', '99'), '进度总览')
        broken_case(plan, 'id-gap', lambda body: set_cell(body, '已完成', first_done, '单元', 'PU-099'),
                    '不连续')
        second_done = rows(text, '已完成')[1][0]
        broken_case(plan, 'duplicate-id',
                    lambda body: set_cell(body, '已完成', second_done, '单元', first_done), '重复')

        # R-001：内容校验失败时，写操作也必须拒绝，且不得勾选完成度自检
        probe = work / 'case-write-refused.md'
        shutil.copyfile(SOURCE, probe)
        body = set_cell(probe.read_text(encoding='utf-8'), '已完成', first_done, '验证证据', '')
        body = re.sub(r'- \[x\] 每个已完成单元都有承载任务与验证证据',
                      '- [ ] 每个已完成单元都有承载任务与验证证据', body)
        probe.write_text(body, encoding='utf-8', newline='\n')
        snapshot_probe = probe.read_bytes()
        result = run(probe, 'sync', expect=1)
        check('验证证据' in (result.stderr + result.stdout), '写操作在内容校验失败时被拒绝')
        probe_text = probe.read_text(encoding='utf-8')
        check(probe.read_bytes() == snapshot_probe, '被拒绝的写操作不改文件')
        check('- [ ] 每个已完成单元都有承载任务与验证证据' in probe_text, '被拒绝时不勾选完成度自检')

        # O-001：新切片必须给 --scope，否则进度总览会写入空值
        probe = work / 'case-new-slice.md'
        shutil.copyfile(SOURCE, probe)
        run(probe, 'add-unit', '--slice', 'S99 自测切片', '--goal', '自测',
            '--criteria', '自测判据', '--paths', 'web/src/x.ts', expect=1)
        run(probe, 'add-unit', '--slice', 'S99 自测切片', '--goal', '自测',
            '--criteria', '自测判据', '--paths', 'web/src/x.ts', '--scope', 'CMP-001')
        probe_text = probe.read_text(encoding='utf-8')
        check(overview(probe_text, 'S99 自测切片') is not None, '新切片补 --scope 后可建档')
        check(overview(probe_text, 'S99 自测切片')[1] == 'CMP-001', '新切片范围写入 --scope 值')

        # O-002：模板外的自检项不得被自动勾选
        probe = work / 'case-custom-check.md'
        shutil.copyfile(SOURCE, probe)
        body = probe.read_text(encoding='utf-8').replace(
            '- [x] 单元编号连续、无重复',
            '- [x] 单元编号连续、无重复\n- [ ] 自造条目：人工确认')
        probe.write_text(body, encoding='utf-8', newline='\n')
        snapshot_probe = probe.read_bytes()
        result = run(probe, 'leftover-add', '--item', '自测遗留', '--source', '自测用例',
                     '--current', '未处理', '--owner', '无', expect=1)
        check('完成度自检未勾选' in (result.stderr + result.stdout), '自造自检项导致写操作被拒绝')
        probe_text = probe.read_text(encoding='utf-8')
        check('- [ ] 自造条目：人工确认' in probe_text, '模板外自检项保持未勾选')
        check(probe.read_bytes() == snapshot_probe, '自检未齐时不写文件')

        check(not list(work.glob('*.tmp')), '正常路径无 .tmp 残留')
    finally:
        shutil.rmtree(work, ignore_errors=True)

    if failures:
        print(f'\n{len(failures)} 项未通过')
        return 1
    print('\n全部通过')
    return 0


if __name__ == '__main__':
    sys.exit(main())
