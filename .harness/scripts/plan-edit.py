#!/usr/bin/env python3
"""实现计划文档（docs/04-implementation-plan.md）的结构化编辑入口。

解决问题：AI 每次同步计划都要整份读入再分段 replace，一个开发任务要改十几次，
每次都重送整份文档的上下文。本脚本把「改表格 + 同步派生段落 + 写变更记录」
合并成一次调用，AI 只需给出本次变化的字段。

设计取舍：Markdown 仍是唯一事实源，不引入 JSON 数据库。脚本按标题定位章节、
按表头定位表格（表头从 104 模板解析，模板是唯一 schema），只改受影响的表格行
与派生段落，其余内容逐字保留。

Ref: TASK-0019（实现计划文档的结构化编辑脚本）

用法:
    python .harness/scripts/plan-edit.py show
    python .harness/scripts/plan-edit.py check
    python .harness/scripts/plan-edit.py sync
    python .harness/scripts/plan-edit.py start --unit PU-014
    python .harness/scripts/plan-edit.py start --unit PU-014 --task TASK-0019
    python .harness/scripts/plan-edit.py progress --unit PU-014 --next "接按键解析"
    python .harness/scripts/plan-edit.py finish --unit PU-014 --delivery "..." --evidence "..."
    python .harness/scripts/plan-edit.py add-unit --slice "S6 动作面" --goal "..." \
        --criteria "..." --paths "web/src/actions/key.ts"
    python .harness/scripts/plan-edit.py add-unit --slice "S11 新切片" --goal "..." \
        --criteria "..." --paths "..." --scope "CMP-001 / FR-060"   # 新切片必须给 --scope
    python .harness/scripts/plan-edit.py leftover-add --item "..." --source "..." \
        --current "..." --owner "PU-014"
    python .harness/scripts/plan-edit.py leftover-close --item "..." --status 已关闭
    python .harness/scripts/plan-edit.py leftover-remove --item "..." --status 已关闭
    python .harness/scripts/plan-edit.py next-id

通用参数（写在子命令之后）：--plan <路径>、--date YYYY-MM-DD、--by <角色>、--dry-run。

写操作一律：改表格 → 重算进度总览计数与合计 → 维护「进行中」空态说明 →
追加变更记录 → 行级与三态校验 → 校验通过后才勾选完成度自检 →
更新 frontmatter 的 updated → 原子写入。校验不通过则不写文件，退出码 1。

退出码: 0 成功；1 输入或文档状态不合法。
"""

import argparse
import datetime
import functools
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import harness_config as cfg  # noqa: E402  —— 路径 / ID 前缀统一从 manifest 读取

MANIFEST = cfg.load_manifest()
DEFAULT_PLAN = cfg.get_path(MANIFEST, 'implementation_plan')
TASKS_INDEX = cfg.get_path(MANIFEST, 'tasks_index')
ARCHIVE_INDEX = cfg.get_path(MANIFEST, 'tasks_archive_index')

HEADING_RE = re.compile(r'^(#{1,6})\s+(.*?)\s*$')
NUMBER_PREFIX_RE = re.compile(r'^\d+(?:\.\d+)*\s+')
SEPARATOR_CELL_RE = re.compile(r'^[-: ]+$')
TASK_ID_RE = cfg.id_regex(MANIFEST, 'task', anchored=False)
PU_ID_RE = cfg.id_regex(MANIFEST, 'plan_unit', anchored=False)
VERSION_RE = re.compile(r'^\d+\.\d+$')
CHECKBOX_RE = re.compile(r'^\s*-\s*\[( |x|X)\]\s*(.*)$')

SECTION_DONE = '已完成'
SECTION_DOING = '进行中'
SECTION_TODO = '待开始'
SECTION_OVERVIEW = '进度总览'
SECTION_LEFTOVER = '遗留与缺口台账'
SECTION_CHANGELOG = '变更记录'
SECTION_CHECKLIST = '完成度自检'

# 三态既是章节标题，也是进度总览的计数口径
STATE_DONE = SECTION_DONE
STATE_DOING = SECTION_DOING
STATE_TODO = SECTION_TODO
STATUS_EMPTY = '未开始'
LEFTOVER_STATES = ('未开始', '已接受', '已关闭')
FINAL_LEFTOVER_STATES = ('已接受', '已关闭')
EMPTY_NOTE_PREFIX = '当前无进行中单元'
EMPTY_CELL = '—'

SECTION_TITLES = (
    SECTION_DONE, SECTION_DOING, SECTION_TODO,
    SECTION_OVERVIEW, SECTION_LEFTOVER, SECTION_CHANGELOG,
)
TEMPLATE_PLAN = ROOT / '.harness' / 'templates' / '104-implementation-plan.md'
TOTAL_LABEL = '合计'
OPTIONAL_COLUMNS = ('说明', '备注')
EMPTY_VALUES = ('', '-', EMPTY_CELL)

# 「剩余判据」缺省沿用「验收判据」
DEFAULT_PROGRESS = '已开工，按任务分解推进'
DEFAULT_NEXT_ACTION = '完成编码与自测'
DEFAULT_DEPENDENCY = '无'
DEFAULT_LEFTOVER = '无'
DEFAULT_LEFTOVER_STATUS = '未开始'
DEFAULT_AUTHOR = 'task-coordinator'


class PlanError(Exception):
    """输入或文档状态不满足操作前提。"""


class Table:
    """章节内的一个 Markdown 表格；行号是 self.lines 的索引。"""

    def __init__(self, header, data_start, end):
        self.header = header
        self.data_start = data_start
        self.end = end
        self.rows = []


def normalize_title(title):
    cleaned = title.replace('**', '').strip()
    return NUMBER_PREFIX_RE.sub('', cleaned).strip()


def clean_cell(value):
    """单元格只允许单行文本；竖线转义，空白折叠。"""
    text = ' '.join(str(value).split())
    return text.replace('|', '\\|')


def split_row(line):
    text = line.strip()
    if text.startswith('|'):
        text = text[1:]
    if text.endswith('|'):
        text = text[:-1]
    cells = []
    current = ''
    for char in text:
        if char == '\\':
            current += char
            continue
        if char == '|':
            cells.append(current.strip())
            current = ''
            continue
        current += char
    cells.append(current.strip())
    return [cell.replace('\\|', '|') for cell in cells]


def format_row(cells):
    return '| ' + ' | '.join(cells) + ' |'


def as_code(value):
    """ID 类单元格统一加反引号，与文档既有写法一致。"""
    text = str(value).strip()
    if not text or text.startswith('`'):
        return text
    return f'`{text}`'


@functools.lru_cache(maxsize=1)
def template_headers():
    """从 104 模板解析六张表的表头，返回不可变结构；模板是表格列的唯一 schema。"""
    try:
        lines = TEMPLATE_PLAN.read_text(encoding='utf-8').splitlines()
    except OSError as exc:
        raise PlanError(f'无法读取实现计划模板 {TEMPLATE_PLAN}：{exc}')
    headers = {}
    current = ''
    for line in lines:
        match = HEADING_RE.match(line)
        if match:
            current = normalize_title(match.group(2))
            continue
        is_table_line = line.lstrip().startswith('|')
        if current in SECTION_TITLES and current not in headers and is_table_line:
            headers[current] = split_row(line)
    missing = [title for title in SECTION_TITLES if title not in headers]
    if missing:
        raise PlanError(f'实现计划模板缺少表格章节：{"、".join(missing)}')
    return tuple((title, tuple(headers[title])) for title in SECTION_TITLES)


def expected_header(title):
    for name, header in template_headers():
        if name == title:
            return list(header)
    raise PlanError(f'实现计划模板缺少章节「{title}」的表格')


@functools.lru_cache(maxsize=1)
def template_checklist_items():
    """模板「完成度自检」的条目文本；只有这些条目允许被自动勾选。"""
    try:
        lines = TEMPLATE_PLAN.read_text(encoding='utf-8').splitlines()
    except OSError as exc:
        raise PlanError(f'无法读取实现计划模板 {TEMPLATE_PLAN}：{exc}')
    items = []
    inside = False
    for line in lines:
        match = HEADING_RE.match(line)
        if match:
            inside = normalize_title(match.group(2)) == SECTION_CHECKLIST
            continue
        box = CHECKBOX_RE.match(line)
        if inside and box:
            items.append(box.group(2).strip())
    if not items:
        raise PlanError('实现计划模板缺少「完成度自检」条目')
    return tuple(items)


def bump_minor(version):
    parts = version.split('.')
    if len(parts) < 2 or any(not part.isdigit() for part in parts):
        raise PlanError(f'版本号格式不合规：{version}')
    parts[-1] = str(int(parts[-1]) + 1)
    return '.'.join(parts)


class Plan:
    """计划文档的解析与编辑。所有写操作都先改内存，校验通过后一次性落盘。"""

    def __init__(self, path, date, author, dry_run):
        self.path = path
        self.date = date
        self.by = author
        self.dry_run = dry_run
        self.lines = path.read_text(encoding='utf-8').splitlines()
        self.changes = []

    # ---------------------------------------------------------------- 解析

    def section_range(self, title):
        target = normalize_title(title)
        start = None
        level = 0
        for index, line in enumerate(self.lines):
            match = HEADING_RE.match(line)
            if not match:
                continue
            current_level = len(match.group(1))
            if start is None:
                if normalize_title(match.group(2)) == target:
                    start = index
                    level = current_level
                continue
            if current_level <= level:
                return start + 1, index
        if start is None:
            raise PlanError(f'文档缺少章节「{title}」')
        return start + 1, len(self.lines)

    def table(self, title):
        expected = expected_header(title)
        start, end = self.section_range(title)
        index = start
        while index < end:
            line = self.lines[index].lstrip()
            if not line.startswith('|'):
                index += 1
                continue
            header = split_row(self.lines[index])
            if index + 1 >= end:
                break
            separator = split_row(self.lines[index + 1])
            is_separator = bool(separator) and all(SEPARATOR_CELL_RE.match(cell) for cell in separator)
            if not is_separator:
                index += 1
                continue
            if header != expected:
                raise PlanError(f'章节「{title}」的表格列与约定不一致：应 [{" | ".join(expected)}]，'
                                f'实际 [{" | ".join(header)}]')
            table = Table(header, index + 2, index + 2)
            cursor = index + 2
            while cursor < end and self.lines[cursor].lstrip().startswith('|'):
                cells = split_row(self.lines[cursor])
                if any(cells):
                    table.rows.append((cursor, cells))
                cursor += 1
            table.end = cursor
            return table
        raise PlanError(f'章节「{title}」中找不到符合表头的表格')

    def tables(self):
        return {
            SECTION_DONE: self.table(SECTION_DONE),
            SECTION_DOING: self.table(SECTION_DOING),
            SECTION_TODO: self.table(SECTION_TODO),
        }

    def units(self):
        """返回 {PU: (状态所在章节, 行单元格)}；重复定义抛错。"""
        found = {}
        duplicates = []
        tables = self.tables()
        for state, table in tables.items():
            for line_index, cells in table.rows:
                if not cells:
                    continue
                if len(cells) != len(table.header):
                    raise PlanError(f'「{state}」表第 {line_index + 1} 行列数为 {len(cells)}，'
                                    f'应为 {len(table.header)}')
                key = cells[0]
                if not PU_ID_RE.fullmatch(key):
                    raise PlanError(f'「{state}」表首列不是单元编号：{key}')
                if key in found:
                    duplicates.append(key)
                    continue
                found[key] = (state, cells)
        if duplicates:
            raise PlanError(f'单元重复出现：{"、".join(sorted(set(duplicates)))}')
        return found

    def assigned_tasks(self):
        """三态表中已占用的任务编号：{TASK: PU}；任务编号不复用。"""
        result = {}
        for key, (state, cells) in self.units().items():
            if state not in (SECTION_DONE, SECTION_DOING):
                continue
            task = cells[2].strip('` ')
            if TASK_ID_RE.fullmatch(task):
                result.setdefault(task, key)
        return result

    def frontmatter_value(self, key):
        start, end = self._frontmatter_bounds()
        for index in range(start, end):
            name, sep, value = self.lines[index].partition(':')
            if sep and name.strip() == key:
                return value.split('#')[0].strip().strip('"').strip("'")
        return ''

    def _frontmatter_bounds(self):
        if not self.lines or self.lines[0].strip() != '---':
            raise PlanError('文档缺少 frontmatter')
        for index in range(1, len(self.lines)):
            if self.lines[index].strip() == '---':
                return 1, index
        raise PlanError('frontmatter 未闭合')

    def set_frontmatter(self, key, value):
        start, end = self._frontmatter_bounds()
        for index in range(start, end):
            name, sep, _ = self.lines[index].partition(':')
            if sep and name.strip() == key:
                self.lines[index] = f'{key}: {value}'
                return
        self.lines.insert(end, f'{key}: {value}')

    # ---------------------------------------------------------------- 表格编辑

    def delete_row(self, line_index):
        del self.lines[line_index]

    def append_row(self, title, cells):
        table = self.table(title)
        self.lines.insert(table.end, format_row([clean_cell(cell) for cell in cells]))

    def replace_rows(self, title, rows):
        table = self.table(title)
        block = [format_row([clean_cell(cell) for cell in row]) for row in rows]
        self.lines[table.data_start:table.end] = block

    def find_row(self, title, key):
        table = self.table(title)
        for line_index, cells in table.rows:
            if cells and cells[0] == key:
                if len(cells) != len(table.header):
                    raise PlanError(f'「{title}」中 {key} 的列数为 {len(cells)}，'
                                    f'应为 {len(table.header)}')
                return line_index, cells
        return None, None

    def update_row(self, title, key, updates):
        line_index, cells = self.find_row(title, key)
        if line_index is None:
            raise PlanError(f'「{title}」中找不到 {key}')
        table = self.table(title)
        if len(cells) != len(table.header):
            raise PlanError(f'{key} 的列数为 {len(cells)}，与表头 {len(table.header)} 不一致')
        for column, value in updates.items():
            if column not in table.header:
                raise PlanError(f'「{title}」没有列「{column}」')
            cells[table.header.index(column)] = clean_cell(value)
        self.lines[line_index] = format_row(cells)

    # ---------------------------------------------------------------- 派生段落

    def counts(self):
        result = {}
        for _, (state, cells) in self.units().items():
            slice_name = cells[1]
            bucket = result.setdefault(slice_name, {STATE_DONE: 0, STATE_DOING: 0, STATE_TODO: 0})
            if state == SECTION_DONE:
                bucket[STATE_DONE] += 1
            elif state == SECTION_DOING:
                bucket[STATE_DOING] += 1
            else:
                bucket[STATE_TODO] += 1
        return result

    def refresh_overview(self):
        table = self.table(SECTION_OVERVIEW)
        labels = []
        existing = {}
        for line_index, cells in table.rows:
            if len(cells) != len(table.header):
                raise PlanError(f'进度总览第 {line_index + 1} 行列数为 {len(cells)}，'
                                f'应为 {len(table.header)}')
            if cells[0] == TOTAL_LABEL:
                continue
            labels.append(cells[0])
            existing[cells[0]] = (cells[1], cells[7])
        counts = self.counts()
        for label in counts:
            if label not in existing:
                labels.append(label)
                existing[label] = (EMPTY_CELL, EMPTY_CELL)
        rows = []
        total_done = total_doing = total_todo = 0
        for label in labels:
            bucket = counts.get(label, {STATE_DONE: 0, STATE_DOING: 0, STATE_TODO: 0})
            done = bucket[STATE_DONE]
            doing = bucket[STATE_DOING]
            todo = bucket[STATE_TODO]
            total = done + doing + todo
            scope, note = existing[label]
            rows.append([label, scope or EMPTY_CELL, str(total), str(done), str(doing), str(todo),
                         self._slice_status(done, doing, todo), note or EMPTY_CELL])
            total_done += done
            total_doing += doing
            total_todo += todo
        rows.append([TOTAL_LABEL, EMPTY_CELL, str(total_done + total_doing + total_todo),
                     str(total_done), str(total_doing), str(total_todo), EMPTY_CELL, EMPTY_CELL])
        self.replace_rows(SECTION_OVERVIEW, rows)

    @staticmethod
    def _slice_status(done, doing, todo):
        if todo == 0 and doing == 0:
            return STATE_DONE
        if done == 0 and doing == 0:
            return STATUS_EMPTY
        return STATE_DOING

    def refresh_progress_note(self):
        start, end = self.section_range(SECTION_DOING)
        table = self.table(SECTION_DOING)
        has_rows = bool(table.rows)
        note_indices = []
        for index in range(start, end):
            if self.lines[index].startswith(EMPTY_NOTE_PREFIX):
                note_indices.append(index)
        if has_rows:
            for index in reversed(note_indices):
                del self.lines[index]
            cursor = self.table(SECTION_DOING).end
            blanks = 0
            while cursor + blanks < len(self.lines) and not self.lines[cursor + blanks].strip():
                blanks += 1
            if blanks > 1:
                del self.lines[cursor + 1:cursor + blanks]
            return
        next_unit = self.next_pending_unit()
        note = f'{EMPTY_NOTE_PREFIX}；下一单元按「{SECTION_TODO}」表的依赖顺序取 {next_unit}。' \
            if next_unit else f'{EMPTY_NOTE_PREFIX}。'
        if note_indices:
            self.lines[note_indices[0]] = note
            note_index = note_indices[0]
            for extra in reversed(note_indices[1:]):
                del self.lines[extra]
        else:
            note_index = self.table(SECTION_DOING).end
            self.lines.insert(note_index, note)
        if note_index > 0 and self.lines[note_index - 1].strip():
            self.lines.insert(note_index, '')
            note_index += 1
        if note_index + 1 >= len(self.lines) or self.lines[note_index + 1].strip():
            self.lines.insert(note_index + 1, '')

    def next_pending_unit(self):
        table = self.table(SECTION_TODO)
        for _, cells in table.rows:
            if cells and PU_ID_RE.fullmatch(cells[0]):
                return cells[0]
        return ''

    def refresh_checklist(self):
        """只勾选模板内的条目；作者追加的自检项必须人工确认。"""
        items = template_checklist_items()
        start, end = self.section_range(SECTION_CHECKLIST)
        for index in range(start, end):
            match = CHECKBOX_RE.match(self.lines[index])
            if not match or match.group(1) != ' ':
                continue
            if match.group(2).strip() not in items:
                continue
            self.lines[index] = re.sub(r'^(\s*-\s*)\[ \]', r'\1[x]', self.lines[index], count=1)

    # ---------------------------------------------------------------- 校验

    def content_issues(self):
        """行级、三态与派生段落的一致性校验；不含「完成度自检」的勾选状态。"""
        problems = []
        try:
            units = self.units()
        except PlanError as exc:
            return [str(exc)]
        problems.extend(self._unit_issues(units))
        for check in (self._cell_issues, self._leftover_issues, self._note_issues):
            try:
                problems.extend(check())
            except PlanError as exc:
                problems.append(str(exc))
        try:
            problems.extend(self._overview_issues(units))
        except PlanError as exc:
            problems.append(str(exc))
        return problems

    def issues(self):
        problems = self.content_issues()
        try:
            problems.extend(self._checklist_issues())
        except PlanError as exc:
            problems.append(str(exc))
        return problems

    def _unit_issues(self, units):
        problems = []
        numbers = [int(key.split('-')[1]) for key in units]
        expected = list(range(1, max(numbers) + 1)) if numbers else []
        missing = [number for number in expected if number not in numbers]
        if missing:
            problems.append(f'单元编号不连续，缺 {", ".join(f"PU-{n:03d}" for n in missing[:5])}')
        assigned = {}
        for key in sorted(units, key=lambda item: int(item.split('-')[1])):
            state, cells = units[key]
            task = ''
            if state in (SECTION_DONE, SECTION_DOING):
                task = cells[2].strip('` ')
                if not TASK_ID_RE.fullmatch(task):
                    problems.append(f'{key} 在「{state}」但「承载任务」不是任务编号：{cells[2] or "空"}')
            elif any(TASK_ID_RE.fullmatch(cell.strip('` ')) for cell in cells[1:]):
                problems.append(f'{key} 未开始却占用了任务编号')
            if not task:
                continue
            if task in assigned:
                problems.append(f'任务 {task} 同时承载 {assigned[task]} 与 {key}')
            else:
                assigned[task] = key
        return problems

    def _cell_issues(self):
        """每行列数与必填单元格；「说明」「备注」可为空。"""
        problems = []
        for title in SECTION_TITLES:
            table = self.table(title)
            for line_index, cells in table.rows:
                if cells and cells[0] == TOTAL_LABEL:
                    continue
                if len(cells) != len(table.header):
                    problems.append(f'「{title}」第 {line_index + 1} 行列数为 {len(cells)}，'
                                    f'应为 {len(table.header)}')
                    continue
                for column, value in zip(table.header, cells):
                    if column in OPTIONAL_COLUMNS:
                        continue
                    if value.strip() in EMPTY_VALUES:
                        problems.append(f'「{title}」第 {line_index + 1} 行列「{column}」为空')
        return problems

    def _overview_issues(self, units):
        problems = []
        table = self.table(SECTION_OVERVIEW)
        counts = self.counts()
        seen = set()
        total_done = total_doing = total_todo = 0
        for _, cells in table.rows:
            if len(cells) != len(table.header):
                continue
            if cells[0] == TOTAL_LABEL:
                continue
            label = cells[0]
            seen.add(label)
            bucket = counts.get(label, {STATE_DONE: 0, STATE_DOING: 0, STATE_TODO: 0})
            done, doing, todo = bucket[STATE_DONE], bucket[STATE_DOING], bucket[STATE_TODO]
            expected = [str(done + doing + todo), str(done), str(doing), str(todo),
                        self._slice_status(done, doing, todo)]
            actual = cells[2:7]
            if expected != actual:
                problems.append(f'进度总览「{label}」计数与单元表不一致：'
                                f'应为 {" / ".join(expected)}，实际 {" / ".join(actual)}')
            total_done += done
            total_doing += doing
            total_todo += todo
        extra = [label for label in counts if label not in seen]
        if extra:
            problems.append(f'进度总览缺少切片行：{"、".join(extra)}')
        total_row = next((cells for _, cells in table.rows if cells and cells[0] == TOTAL_LABEL), None)
        expected_total = [str(total_done + total_doing + total_todo),
                          str(total_done), str(total_doing), str(total_todo)]
        if total_row is None:
            problems.append('进度总览缺少「合计」行')
        elif total_row[2:6] != expected_total:
            problems.append(f'进度总览合计应为 {" / ".join(expected_total)}，'
                            f'实际 {" / ".join(total_row[2:6])}')
        return problems

    def _leftover_issues(self):
        problems = []
        table = self.table(SECTION_LEFTOVER)
        for _, cells in table.rows:
            if len(cells) != len(table.header):
                continue
            if cells[4] not in LEFTOVER_STATES:
                problems.append(f'遗留「{cells[0]}」状态取值非法：{cells[4]}')
        return problems

    def _note_issues(self):
        start, end = self.section_range(SECTION_DOING)
        notes = [self.lines[index] for index in range(start, end)
                 if self.lines[index].startswith(EMPTY_NOTE_PREFIX)]
        has_rows = bool(self.table(SECTION_DOING).rows)
        if has_rows and notes:
            return ['「进行中」已有单元，但仍保留空态说明']
        if not has_rows and not notes:
            return ['「进行中」没有单元，但缺少空态说明']
        return []

    def _checklist_issues(self):
        start, end = self.section_range(SECTION_CHECKLIST)
        unchecked = []
        for index in range(start, end):
            match = CHECKBOX_RE.match(self.lines[index])
            if match and match.group(1) == ' ':
                unchecked.append(match.group(2).strip())
        return [f'完成度自检未勾选：{item}' for item in unchecked[:3]]

    # ---------------------------------------------------------------- 写操作

    def log(self, summary):
        version = self.frontmatter_value('version')
        if not VERSION_RE.fullmatch(version):
            raise PlanError(f'frontmatter 的 version 缺失或格式不合规：{version or "空"}')
        self.append_row(SECTION_CHANGELOG, [version, self.date, summary, self.by])
        self.changes.append(summary)

    def finish_write(self):
        problems = self.content_issues()
        if problems:
            raise PlanError('文档校验未通过，未写入：\n  - ' + '\n  - '.join(problems))
        self.refresh_checklist()
        remaining = self._checklist_issues()
        if remaining:
            raise PlanError('完成度自检未全部勾选，未写入（模板外条目需人工确认）：\n  - '
                            + '\n  - '.join(remaining))
        self.set_frontmatter('updated', self.date)
        text = '\n'.join(self.lines) + '\n'
        if self.dry_run:
            print('dry-run：未写入 ' + str(self.path))
            return
        temp_path = self.path.with_suffix(self.path.suffix + '.tmp')
        try:
            temp_path.write_text(text, encoding='utf-8', newline='\n')
            temp_path.replace(self.path)
        except OSError as exc:
            raise PlanError(f'写入 {self.path} 失败：{exc}') from exc
        finally:
            if temp_path.exists():
                try:
                    temp_path.unlink()
                except OSError as cleanup_error:
                    print(f'警告：临时文件清理失败：{cleanup_error}', file=sys.stderr)

    def summary(self, action):
        version = self.frontmatter_value('version') or '0.0'
        print(f'[{action}] {self.path.name} v{version} / {self.date}')
        for change in self.changes:
            print(f'  - {change}')
        counts = self.counts()
        done = sum(item[STATE_DONE] for item in counts.values())
        doing = sum(item[STATE_DOING] for item in counts.values())
        todo = sum(item[STATE_TODO] for item in counts.values())
        print(f'  进度：已完成 {done} / 进行中 {doing} / 未开始 {todo}')


def next_task_id():
    pattern = re.compile(r'TASK-(\d{4})')
    numbers = []
    for path in (TASKS_INDEX, ARCHIVE_INDEX):
        if path.is_file():
            numbers.extend(int(value) for value in pattern.findall(path.read_text(encoding='utf-8')))
    active = ROOT / '.harness' / 'tasks' / 'active'
    if active.is_dir():
        numbers.extend(int(path.name.split('-')[1]) for path in active.iterdir()
                       if path.is_dir() and pattern.fullmatch(path.name))
    return f'TASK-{(max(numbers) + 1) if numbers else 1:04d}'


def next_pu_id(plan):
    numbers = [int(key.split('-')[1]) for key in plan.units()]
    return f'PU-{(max(numbers) + 1) if numbers else 1:03d}'


def require(value, name):
    if not value:
        raise PlanError(f'缺少必填参数 --{name}')
    return value


# ---------------------------------------------------------------- 子命令

def cmd_show(plan):
    counts = plan.counts()
    done = sum(item[STATE_DONE] for item in counts.values())
    doing = sum(item[STATE_DOING] for item in counts.values())
    todo = sum(item[STATE_TODO] for item in counts.values())
    print(f'计划 {plan.path.name} v{plan.frontmatter_value("version")} '
          f'更新于 {plan.frontmatter_value("updated")}')
    print(f'进度：已完成 {done} / 进行中 {doing} / 未开始 {todo}，合计 {done + doing + todo}')
    doing_table = plan.table(SECTION_DOING)
    if doing_table.rows:
        for _, cells in doing_table.rows:
            print(f'进行中：{cells[0]}（{cells[1]}）{cells[2]}；下一步 {cells[5]}')
    else:
        print('进行中：无')
    pending = [cells[0] for _, cells in plan.table(SECTION_TODO).rows][:3]
    print(f'下一批：{"、".join(pending) if pending else "无"}')
    leftover = {}
    for _, cells in plan.table(SECTION_LEFTOVER).rows:
        leftover[cells[4]] = leftover.get(cells[4], 0) + 1
    detail = '、'.join(f'{key} {value}' for key, value in leftover.items()) or '无'
    print(f'遗留：{detail}')
    print(f'下一个任务编号：{next_task_id()}；下一个单元编号：{next_pu_id(plan)}')


def cmd_check(plan):
    problems = plan.issues()
    if problems:
        print('检查未通过：')
        for problem in problems:
            print(f'  - {problem}')
        return 1
    print('检查通过：单元编号、三态一致性、进度总览计数、进行中空态、遗留台账、完成度自检均一致')
    return 0


def cmd_sync(plan):
    before = list(plan.lines)
    plan.refresh_overview()
    plan.refresh_progress_note()
    plan.refresh_checklist()
    if plan.lines == before:
        print('派生段落已一致，无需写入')
        return 0
    plan.log('同步派生段落：进度总览计数与进行中空态说明')
    plan.finish_write()
    plan.summary('sync')


def cmd_start(plan, args):
    unit = require(args.unit, 'unit')
    line_index, cells = plan.find_row(SECTION_TODO, unit)
    if line_index is None:
        raise PlanError(f'{unit} 不在待开始表；进行中与已完成表不能重复开工')
    task = args.task or next_task_id()
    if not TASK_ID_RE.fullmatch(task):
        raise PlanError(f'任务编号格式不合规：{task}')
    used = plan.assigned_tasks()
    if task in used:
        raise PlanError(f'{task} 已被 {used[task]} 占用；任务编号不复用，'
                        f'下一个可用编号：{next_task_id()}')
    progress = args.progress or DEFAULT_PROGRESS
    remaining = args.remaining or cells[3]
    if remaining.strip() in EMPTY_VALUES:
        raise PlanError(f'{unit} 的「验收判据」为空，先补齐待开始行再开工')
    next_action = args.next or DEFAULT_NEXT_ACTION
    plan.delete_row(line_index)
    plan.append_row(SECTION_DOING, [unit, cells[1], as_code(task), progress, remaining, next_action])
    plan.refresh_overview()
    plan.refresh_progress_note()
    plan.log(f'{unit} 开工，登记 {task} 并移入进行中')
    plan.finish_write()
    plan.summary('start')
    print(f'  下一步：按 {task} 的任务分解推进；收尾用 finish 关单')


def cmd_progress(plan, args):
    unit = require(args.unit, 'unit')
    updates = {}
    if args.current:
        updates['当前进度'] = args.current
    if args.remaining:
        updates['剩余判据'] = args.remaining
    if args.next:
        updates['下一步'] = args.next
    if not updates:
        raise PlanError('至少给一个字段：--current、--remaining、--next')
    plan.update_row(SECTION_DOING, unit, updates)
    note = args.note or f'{unit} 更新进度：{"、".join(updates)}'
    plan.log(note)
    plan.finish_write()
    plan.summary('progress')


def cmd_finish(plan, args):
    unit = require(args.unit, 'unit')
    line_index, cells = plan.find_row(SECTION_DOING, unit)
    if line_index is None:
        raise PlanError(f'{unit} 不在进行中表；待开始单元未开工，已完成单元不能重复关单')
    delivery = require(args.delivery, 'delivery')
    evidence = require(args.evidence, 'evidence')
    leftover = args.leftover or DEFAULT_LEFTOVER
    plan.delete_row(line_index)
    plan.append_row(SECTION_DONE, [unit, cells[1], as_code(cells[2]), delivery, evidence, leftover])
    plan.refresh_overview()
    plan.refresh_progress_note()
    plan.log(f'{unit} 完成并移入已完成（{cells[2]}）')
    plan.finish_write()
    plan.summary('finish')


def cmd_add_unit(plan, args):
    version = plan.frontmatter_value('version')
    if not VERSION_RE.fullmatch(version):
        raise PlanError(f'frontmatter 的 version 缺失或格式不合规：{version or "空"}')
    unit = next_pu_id(plan)
    slice_name = require(args.slice, 'slice')
    goal = require(args.goal, 'goal')
    criteria = require(args.criteria, 'criteria')
    paths = require(args.paths, 'paths')
    deps = args.deps or DEFAULT_DEPENDENCY
    known = [cells[0] for _, cells in plan.table(SECTION_OVERVIEW).rows]
    if slice_name not in known and not args.scope:
        raise PlanError(f'新切片「{slice_name}」需要 --scope 说明范围（CMP / FR），'
                        f'否则进度总览会写入空值')
    plan.append_row(SECTION_TODO, [unit, slice_name, goal, criteria, deps, paths])
    plan.refresh_overview()
    if slice_name not in known:
        updates = {'范围': args.scope}
        if args.note:
            updates['说明'] = args.note
        plan.update_row(SECTION_OVERVIEW, slice_name, updates)
    plan.set_frontmatter('version', bump_minor(plan.frontmatter_value('version')))
    plan.log(f'新增单元 {unit}（{slice_name}）：{goal}')
    plan.finish_write()
    plan.summary('add-unit')
    print(f'  新单元：{unit}；开工用 start --unit {unit}')


def cmd_leftover_add(plan, args):
    item = require(args.item, 'item')
    source = require(args.source, 'source')
    current = require(args.current, 'current')
    owner = require(args.owner, 'owner')
    status = args.status or DEFAULT_LEFTOVER_STATUS
    if status not in LEFTOVER_STATES:
        raise PlanError(f'状态只能是 {" / ".join(LEFTOVER_STATES)}')
    plan.append_row(SECTION_LEFTOVER, [item, source, current, owner, status])
    plan.log(f'登记遗留：{item}（承接 {owner}）')
    plan.finish_write()
    plan.summary('leftover-add')


def cmd_leftover_close(plan, args):
    item = require(args.item, 'item')
    status = require(args.status, 'status')
    if status not in FINAL_LEFTOVER_STATES:
        raise PlanError(f'收口状态只能是 {" / ".join(FINAL_LEFTOVER_STATES)}')
    table = plan.table(SECTION_LEFTOVER)
    matches = [cells for _, cells in table.rows if cells and cells[0] == item]
    if not matches:
        matches = [cells for _, cells in table.rows if cells and item in cells[0]]
    if not matches:
        raise PlanError(f'遗留台账找不到「{item}」')
    if len(matches) > 1:
        raise PlanError(f'「{item}」匹配到 {len(matches)} 条，请给出完整名称')
    key = matches[0][0]
    updates = {'状态': status}
    if args.current:
        updates['现状'] = args.current
    plan.update_row(SECTION_LEFTOVER, key, updates)
    plan.log(f'遗留「{key}」置为{status}')
    plan.finish_write()
    plan.summary('leftover-close')


def cmd_leftover_remove(plan, args):
    item = require(args.item, 'item')
    status = require(args.status, 'status')
    table = plan.table(SECTION_LEFTOVER)
    matches = [(index, cells) for index, cells in table.rows if cells and cells[0] == item]
    if not matches:
        raise PlanError(f'遗留台账找不到「{item}」')
    selected = [(index, cells) for index, cells in matches if cells[4] == status]
    if not selected:
        states = '、'.join(cells[4] for _, cells in matches)
        raise PlanError(f'「{item}」的状态为 {states}，与 {status} 不符')
    if len(selected) > 1:
        raise PlanError(f'「{item}」在 {status} 下有 {len(selected)} 条，无法判定删除哪一条')
    plan.delete_row(selected[0][0])
    plan.log(f'删除遗留「{item}」（{status}）')
    plan.finish_write()
    plan.summary('leftover-remove')


def cmd_next_id(plan):
    print(f'{next_task_id()}\n{next_pu_id(plan)}')


# ---------------------------------------------------------------- 入口

def build_parser():
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument('--plan', default=str(DEFAULT_PLAN), help='计划文档路径，默认 docs/04-implementation-plan.md')
    common.add_argument('--date', default='', help='写入日期 YYYY-MM-DD，缺省取当天')
    common.add_argument('--by', default=DEFAULT_AUTHOR, help='变更记录作者，默认 task-coordinator')
    common.add_argument('--dry-run', action='store_true', help='只校验不写入')

    parser = argparse.ArgumentParser(description='实现计划文档的结构化编辑入口')
    sub = parser.add_subparsers(dest='command', required=True)

    sub.add_parser('show', parents=[common], help='紧凑输出进度，接手时替代整份读文档')
    sub.add_parser('check', parents=[common], help='校验三态、计数、空态与台账')
    sub.add_parser('sync', parents=[common], help='重算进度总览与自检勾选')
    sub.add_parser('next-id', parents=[common], help='打印下一个任务与单元编号')

    start = sub.add_parser('start', parents=[common], help='待开始 → 进行中并登记任务')
    start.add_argument('--unit', required=True)
    start.add_argument('--task', default='', help='缺省按最大序号加一自动领取')
    start.add_argument('--progress', default='')
    start.add_argument('--remaining', default='', help='缺省沿用待开始表的验收判据')
    start.add_argument('--next', default='')

    progress = sub.add_parser('progress', parents=[common], help='更新进行中单元的进度字段')
    progress.add_argument('--unit', required=True)
    progress.add_argument('--current', default='')
    progress.add_argument('--remaining', default='')
    progress.add_argument('--next', default='')
    progress.add_argument('--note', default='', help='变更记录里的摘要')

    finish = sub.add_parser('finish', parents=[common], help='进行中 → 已完成')
    finish.add_argument('--unit', required=True)
    finish.add_argument('--delivery', required=True)
    finish.add_argument('--evidence', required=True)
    finish.add_argument('--leftover', default='')

    add_unit = sub.add_parser('add-unit', parents=[common], help='新增待开始单元，自动取号并升版本')
    add_unit.add_argument('--slice', required=True)
    add_unit.add_argument('--goal', required=True)
    add_unit.add_argument('--criteria', required=True)
    add_unit.add_argument('--paths', required=True)
    add_unit.add_argument('--deps', default='')
    add_unit.add_argument('--scope', default='', help='新切片的范围列')
    add_unit.add_argument('--note', default='', help='新切片的说明列')

    leftover_add = sub.add_parser('leftover-add', parents=[common], help='登记遗留')
    leftover_add.add_argument('--item', required=True)
    leftover_add.add_argument('--source', required=True)
    leftover_add.add_argument('--current', required=True)
    leftover_add.add_argument('--owner', required=True)
    leftover_add.add_argument('--status', default='')

    leftover_close = sub.add_parser('leftover-close', parents=[common], help='收口遗留')
    leftover_close.add_argument('--item', required=True)
    leftover_close.add_argument('--status', required=True)
    leftover_close.add_argument('--current', default='')

    leftover_remove = sub.add_parser('leftover-remove', parents=[common],
                                     help='删除误登记的遗留（同名多条时用状态消歧）')
    leftover_remove.add_argument('--item', required=True)
    leftover_remove.add_argument('--status', required=True)

    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    plan_path = Path(args.plan)
    if not plan_path.is_absolute():
        plan_path = (Path.cwd() / plan_path).resolve()
    if not plan_path.is_file():
        print(f'计划文档不存在：{plan_path}', file=sys.stderr)
        return 1
    date = args.date or datetime.date.today().isoformat()
    try:
        datetime.date.fromisoformat(date)
    except ValueError:
        print(f'错误：--date 必须是 YYYY-MM-DD 且为真实日期：{date}', file=sys.stderr)
        return 1
    plan = Plan(plan_path, date, args.by, args.dry_run)
    commands = {
        'show': lambda: cmd_show(plan),
        'check': lambda: cmd_check(plan),
        'sync': lambda: cmd_sync(plan),
        'next-id': lambda: cmd_next_id(plan),
        'start': lambda: cmd_start(plan, args),
        'progress': lambda: cmd_progress(plan, args),
        'finish': lambda: cmd_finish(plan, args),
        'add-unit': lambda: cmd_add_unit(plan, args),
        'leftover-add': lambda: cmd_leftover_add(plan, args),
        'leftover-close': lambda: cmd_leftover_close(plan, args),
        'leftover-remove': lambda: cmd_leftover_remove(plan, args),
    }
    try:
        return commands[args.command]() or 0
    except PlanError as exc:
        print(f'错误：{exc}', file=sys.stderr)
        return 1
    except (IndexError, KeyError, ValueError) as exc:
        print(f'错误：文档结构异常（{type(exc).__name__}: {exc}），建议先运行 check', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
