#!/usr/bin/env python3
"""归档 .harness/tasks/active 下的任务目录并同步双索引。

用法:
    python .harness/scripts/archive-task.py TASK-0010 [--dry-run]
    python .harness/scripts/archive-task.py TASK-0010 --completed-date 2026-11-25

约束:
    - 只接受形如 TASK-0001 的任务 ID
    - 任务必须处于 done，且必备文件齐全
    - 归档目标已存在时拒绝执行
    - --dry-run 只打印计划，不修改文件
    - 实现计划的单元状态与验证证据需更新，脚本只输出提示
"""

import argparse
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HARNESS = ROOT / '.harness'
sys.path.insert(0, str(Path(__file__).resolve().parent))
import harness_config as cfg  # noqa: E402  —— 路径 / ID / 干系人标识统一从 manifest 读取

MANIFEST = cfg.load_manifest()
ACTIVE_ROOT = cfg.get_path(MANIFEST, 'tasks_active')
ARCHIVE_ROOT = cfg.get_path(MANIFEST, 'tasks_archive')
ACTIVE_INDEX = cfg.get_path(MANIFEST, 'tasks_index')
ARCHIVE_INDEX = cfg.get_path(MANIFEST, 'tasks_archive_index')
IMPLEMENTATION_PLAN = cfg.get_path(MANIFEST, 'implementation_plan')
REQUIRED_FILES = ('task.md', 'handoff-context.md', 'work-log.md')
TASK_MODES = MANIFEST.get('task_modes', {})
MODE_REQUIRED_FILES = {
    name: tuple(config.get('required_files', REQUIRED_FILES))
    for name, config in TASK_MODES.items() if isinstance(config, dict) and 'required_files' in config
}
TASK_ID_RE = cfg.id_regex(MANIFEST, 'task')
DATE_LENGTH = 10
DEFAULT_KNOWLEDGE = '无（待沉淀）'
DONE_STATUS = 'done'
ARCHIVED_STATUS = 'archived'
STAKEHOLDER = cfg.primary_stakeholder(MANIFEST)
G5_PENDING_ROW = f'| G5 归档 | 待确认 | {STAKEHOLDER} / — |'
G5_CONFIRMED_PREFIX = f'| G5 归档 | 已确认 | {STAKEHOLDER} / '


def read_lines(path):
    """读取 UTF-8 文本行。
    @param path 文件路径
    @return 去除换行符后的行列表
    """
    return path.read_text(encoding='utf-8').splitlines()


def write_lines(path, lines):
    """写入 UTF-8 文本行并统一 LF。
    @param path 文件路径
    @param lines 行列表
    @return 无
    """
    path.write_text('\n'.join(lines) + '\n', encoding='utf-8', newline='\n')


def parse_frontmatter(path):
    """解析顶层 frontmatter 键值。
    @param path 文件路径
    @return 键值字典
    """
    data = {}
    lines = read_lines(path)
    if not lines:
        return data
    if lines[0].strip() != '---':
        return data
    for line in lines[1:]:
        if line.strip() == '---':
            break
        if line.startswith((' ', '\t', '#')):
            continue
        if ':' not in line:
            continue
        key, _, value = line.partition(':')
        data[key.strip()] = value.split('#')[0].strip().strip('"')
    return data


def replace_frontmatter_value(text, key, value):
    """替换 frontmatter 顶层键的值。
    @param text 文件全文
    @param key 键名
    @param value 新值
    @return 替换后的全文
    """
    pattern = re.compile(r'^(' + re.escape(key) + r'):.*$', re.MULTILINE)
    new_line = key + ': ' + value
    result, count = pattern.subn(new_line, text, count=1)
    if count == 0:
        raise ValueError('frontmatter 缺少字段：' + key)
    return result


def confirm_gate_row(text, date):
    """把交接摘要中的 G5 待确认行改为已确认。
    @param text 交接摘要全文
    @param date 确认日期
    @return 更新后的全文
    """
    if G5_PENDING_ROW not in text:
        return text
    new_row = G5_CONFIRMED_PREFIX + date + ' |'
    return text.replace(G5_PENDING_ROW, new_row, 1)


def remove_index_row(lines, task_id):
    """从活跃索引中移除指定任务行。
    @param lines 索引行列表
    @param task_id 任务编号
    @return 新行列表
    """
    prefix = '| ' + task_id + ' |'
    result = []
    removed = 0
    for line in lines:
        if line.startswith(prefix):
            removed = removed + 1
            continue
        result.append(line)
    if removed != 1:
        raise ValueError('活跃索引中的任务行数量异常：' + str(removed))
    return result


def append_archive_row(lines, task_id, title, date, knowledge):
    """在归档索引末尾追加任务行。
    @param lines 归档索引行列表
    @param task_id 任务编号
    @param title 任务标题
    @param date 完成日期
    @param knowledge 沉淀知识 ID
    @return 新行列表
    """
    path_cell = '`tasks/archive/' + task_id + '/`'
    row = '| ' + task_id + ' | ' + title + ' | ' + date + ' | ' + path_cell + ' | ' + knowledge + ' |'
    result = list(lines)
    result.append(row)
    return result


def parse_args(argv):
    """解析命令行参数。
    @param argv 参数列表
    @return 参数对象
    """
    parser = argparse.ArgumentParser(description='归档任务目录并同步双索引。')
    parser.add_argument('task_id', nargs='?', help='任务编号，形如 TASK-0001')
    parser.add_argument('--dry-run', action='store_true', help='只打印将执行的变更，不修改文件')
    parser.add_argument('--completed-date', help='完成日期，默认取 task.md 的 updated 字段')
    parser.add_argument('--knowledge', help='沉淀知识 ID，默认填无（待沉淀）')
    if len(argv) == 0:
        parser.print_help()
        return None
    args = parser.parse_args(argv)
    if args.task_id is None:
        parser.print_help()
        return None
    return args


def main(argv):
    """执行任务归档。
    @param argv 参数列表
    @return 退出码，0 表示成功，2 表示校验失败
    """
    args = parse_args(argv)
    if args is None:
        return 0

    task_id = args.task_id
    if TASK_ID_RE.match(task_id) is None:
        print('错误：任务 ID 必须形如 TASK-0001。', file=sys.stderr)
        return 2

    source = ACTIVE_ROOT / task_id
    destination = ARCHIVE_ROOT / task_id

    if not source.is_dir():
        print('错误：在办任务目录不存在：' + str(source), file=sys.stderr)
        return 2
    if destination.exists():
        print('错误：归档目标已存在：' + str(destination), file=sys.stderr)
        return 2

    metadata = parse_frontmatter(source / 'task.md')
    task_mode = metadata.get('mode') or TASK_MODES.get('default', 'full')
    if task_mode not in MODE_REQUIRED_FILES:
        print('错误：任务 mode 未登记在 manifest.task_modes：' + task_mode, file=sys.stderr)
        return 2
    for name in MODE_REQUIRED_FILES[task_mode]:
        if not (source / name).is_file():
            print(f'错误：任务（{task_mode}）缺少必备文件：' + name, file=sys.stderr)
            return 2

    status = metadata.get('status', '')
    if DONE_STATUS != status:
        print('错误：任务状态必须为 done，当前为：' + status, file=sys.stderr)
        return 2

    title = metadata.get('title', '')
    if not title:
        title = task_id

    date = args.completed_date
    if not date:
        date = metadata.get('updated', '')[:DATE_LENGTH]
    if not date:
        print('错误：缺少完成日期，请用 --completed-date 指定。', file=sys.stderr)
        return 2

    knowledge = args.knowledge
    if not knowledge:
        knowledge = DEFAULT_KNOWLEDGE

    if args.dry_run:
        print('演练：不修改任何文件。')
        print('将移动：' + str(source) + ' -> ' + str(destination))
        print('将更新：task.md、handoff-context.md、活跃索引、归档索引')
        print(f'请更新 {IMPLEMENTATION_PLAN.relative_to(ROOT)} 的单元状态与验证证据。')
        return 0

    shutil.move(str(source), str(destination))

    task_path = destination / 'task.md'
    task_text = task_path.read_text(encoding='utf-8')
    task_text = replace_frontmatter_value(task_text, 'status', ARCHIVED_STATUS)
    task_path.write_text(task_text, encoding='utf-8', newline='\n')

    handoff_path = destination / 'handoff-context.md'
    handoff_text = handoff_path.read_text(encoding='utf-8')
    handoff_text = replace_frontmatter_value(handoff_text, 'status', ARCHIVED_STATUS)
    handoff_text = confirm_gate_row(handoff_text, date)
    handoff_path.write_text(handoff_text, encoding='utf-8', newline='\n')

    active_lines = remove_index_row(read_lines(ACTIVE_INDEX), task_id)
    write_lines(ACTIVE_INDEX, active_lines)

    archive_lines = append_archive_row(read_lines(ARCHIVE_INDEX), task_id, title, date, knowledge)
    write_lines(ARCHIVE_INDEX, archive_lines)

    print('已归档任务：' + task_id)
    print(f'请更新 {IMPLEMENTATION_PLAN.relative_to(ROOT)} 的单元状态与验证证据。')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
