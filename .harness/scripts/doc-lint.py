#!/usr/bin/env python3
"""校验正式的「需求 / 设计 / 实现计划」文档是否符合模板结构与追溯要求。

模板即 schema：章节清单与表格列直接从 templates/10x-*.md 推导，不另建配置，
因此模板一改，校验规则自动跟着改，不存在第二份事实源。

用法:
    python .harness/scripts/doc-lint.py                    # 检查 docs/ 下所有正式文档
    python .harness/scripts/doc-lint.py <file.md> [...]     # 检查指定文件
    python .harness/scripts/doc-lint.py --gate             # 门禁模式：空值 / 追溯 / 自检 / 状态全部按 error
    python .harness/scripts/doc-lint.py --json             # 机器可读输出
    python .harness/scripts/doc-lint.py --list-rules       # 列出规则

规则编号沿用 contextlint（结构化 Markdown 校验器）的分类，便于对照外部工具:
    SEC  章节：存在性 SEC-001、顺序 SEC-002、内容非空 SEC-003
    TBL  表格：列与模板一致 TBL-001、单元格为空 TBL-002
    ID   标识：格式 ID-001、唯一 ID-002、编号连续 ID-003
    REF  引用：悬空引用 REF-001、跨文档引用源缺失 REF-002
    GRP  追溯：需求被设计覆盖 GRP-001、组件与模块对应 GRP-002、ADR 有正文 GRP-003、
               错误码已登记 GRP-004
    CHK  清单：完成度自检未勾选 CHK-001
    CTX  语境：模板占位符残留 CTX-001、模糊表述 CTX-002
    DOC  文档头：frontmatter 必填 DOC-001、门禁状态 DOC-002

级别: draft（默认，允许未完成）只把结构性错误记为 error，其余为 warning；
      --gate 时所有规则按 error 处理，用于 G1 / G2 门禁前自检。

退出码: 0 无 error；1 存在 error；2 用法或解析错误。
"""

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HARNESS = ROOT / '.harness'
TEMPLATES = HARNESS / 'templates'
sys.path.insert(0, str(Path(__file__).resolve().parent))
import harness_config as cfg  # noqa: E402  —— 路径 / 干系人标识统一从 manifest 读取

MANIFEST = cfg.load_manifest()
DOCS = cfg.get_path(MANIFEST, 'docs')
STAKEHOLDER_IDS = cfg.stakeholder_ids(MANIFEST)
PRIMARY_STAKEHOLDER = cfg.primary_stakeholder(MANIFEST)
# 正式文档统一放 docs/，文件名带两位数字前缀表示软件工程阶段顺序
DOC_FILE_RE = re.compile(r'^\d{2}-[A-Za-z0-9][A-Za-z0-9-]*\.md$')

# doc_type + design_level → 模板文件
TEMPLATE_BY_KIND = {
    ('requirements', None): '101-requirements.md',
    ('design', 'architecture'): '102-architecture-design.md',
    ('design', 'implementation'): '103-implementation-design.md',
    ('plan', None): '104-implementation-plan.md',
}

# 无门禁的文档类型：活文档随任务开工与关单更新，不要求 status=confirmed
UNGATED_KINDS = {('plan', None)}

# 每种文档里「哪些章节定义 ID」。键按章节标题前缀匹配，值为 (前缀, 位数)
ID_SECTIONS = {
    ('requirements', None): {
        '使用场景': ('SC', 3),
        '功能需求': ('FR', 3),
        '非功能需求': ('NFR', 3),
        '约束与限制': ('C', 3),
        '假设与依赖': ('A', 3),
        '待确认问题': ('Q', 3),
    },
    ('design', 'architecture'): {
        '总体架构': ('CMP', 3),
        '外部接口清单': ('IF', 3),
        '架构决策记录': ('ADR', 3),
        '安全威胁与数据分级': ('T', 3),
    },
    ('design', 'implementation'): {
        '接口契约': ('API', 3),
        '测试要点': ('TP', 3),
    },
    ('plan', None): {
        '交付单元': ('PU', 3),
    },
}

# ID 前缀归属的文档类型，用于判断跨文档引用是否可解析
PREFIX_HOME = {
    'FR': 'requirements', 'NFR': 'requirements', 'SC': 'requirements',
    'C': 'requirements', 'A': 'requirements', 'Q': 'requirements',
    'CMP': 'architecture', 'IF': 'architecture', 'ADR': 'architecture', 'T': 'architecture',
    'API': 'implementation', 'DD': 'implementation', 'TP': 'implementation',
    'REQ': 'requirements', 'ARCH': 'architecture',
    'PL': 'plan', 'PU': 'plan',
}

# 模板写明「可整节删除」的章节：不出现不算缺，出现则必须填内容
DELETABLE_SECTIONS = {
    '术语与定义',
    '性能', '安全', '可靠性', '可用性', '兼容性', '可维护性', '可观测性', '合规', '资源与成本',
}
# 允许留空的列
OPTIONAL_COLUMNS = {'说明', '备注'}
# 不做模糊词扫描的章节（这些章节本来就在讨论不确定性与历史）
VAGUE_EXEMPT_SECTIONS = ('变更记录', '模板变更记录', '风险与备选方案', '演进与兼容', '填写说明')

RECOMMENDED_FIELDS = {
    'requirements': ('doc_id', 'doc_type', 'stage', 'status', 'stakeholder', 'version', 'updated', 'confirmed_by'),
    'design': ('doc_id', 'doc_type', 'stage', 'status', 'stakeholder', 'version', 'updated', 'based_on', 'confirmed_by'),
    'implementation': ('doc_id', 'doc_type', 'design_level', 'stage', 'status', 'stakeholder',
                       'version', 'updated', 'based_on', 'confirmed_by'),
    'plan': ('doc_id', 'doc_type', 'stage', 'status', 'stakeholder', 'version', 'updated', 'based_on'),
}

PLACEHOLDER_PATTERNS = [
    re.compile(r'\{\{[^}]*\}\}'),
    re.compile(r'<(?:输入|动作|结果|系统|原因|模块名|需求名称|标题|任务标题|文件名|日期|数字)>'),
    re.compile(r'\bTBD\b|\bTODO\b|待补充|待填写|此处填写|xxx+', re.IGNORECASE),
]

# INCOSE GtWR R7/R8/R9 的中文对应，只收高频且几乎总是问题的词
VAGUE_TERMS = [
    '尽快', '尽可能', '尽量', '适当', '适度', '大概', '大约', '若干', '某些', '一些',
    '较快', '更快的', '足够', '充分', '合理', '友好', '高效', '稳定可靠', '等等',
    '如有必要', '必要时', '如有可能', '视情况', '原则上', '基本上',
]

RULE_HELP = '''
SEC-001 必需章节缺失        SEC-002 章节顺序与模板不一致    SEC-003 章节为空
TBL-001 表格列与模板不一致   TBL-002 单元格为空（门禁级）
ID-001  编号格式不合规      ID-002  同一文档内重复定义      ID-003  编号跳号
REF-001 引用的 ID 无人定义   REF-002 引用归属文档未提供（仅提示）
GRP-001 需求未被设计覆盖     GRP-002 组件覆盖 / 引用不一致
GRP-003 ADR 只有摘要无正文   GRP-004 接口引用的错误码未登记
CHK-001 完成度自检未勾选     CTX-001 残留模板占位符        CTX-002 模糊表述
DOC-001 frontmatter 不合规   DOC-002 门禁状态未就绪
'''

HEADING_RE = re.compile(r'^(#{1,6})\s+(.*?)\s*$')
FENCE_RE = re.compile(r'^\s*(```|~~~)')
NUMBER_PREFIX_RE = re.compile(r'^\d+(?:\.\d+)*\s+')
ID_RE = re.compile(r'(?<![A-Za-z0-9-])([A-Z]{1,5})-(\d{2,4})(?:-(\d{2}))?(?![0-9A-Za-z-])')
CHECKBOX_RE = re.compile(r'^\s*-\s*\[( |x|X)\]\s*(.*)$')


class Finding:
    __slots__ = ('rule', 'path', 'line', 'message', 'level')

    def __init__(self, rule, path, line, message, level='error'):
        self.rule = rule
        self.path = path
        self.line = line
        self.message = message
        self.level = level

    def as_dict(self):
        return {'rule': self.rule, 'file': str(self.path), 'line': self.line,
                'message': self.message, 'level': self.level}


# ---------------------------------------------------------------- 文本解析

def split_frontmatter(text):
    """返回 (meta, body, body_start_line)。meta 只取顶层 key: value。"""
    lines = text.splitlines()
    if not lines or lines[0].strip() != '---':
        return {}, text, 1
    meta = {}
    for index, line in enumerate(lines[1:], start=1):
        if line.strip() == '---':
            body = '\n'.join(lines[index + 1:])
            return meta, body, index + 2
        if line.startswith((' ', '\t')) or ':' not in line:
            continue
        key, _, value = line.partition(':')
        if key.strip().startswith('#'):
            continue
        meta[key.strip()] = value.split('#')[0].strip().strip('"').strip("'")
    return {}, text, 1


def strip_comments(text):
    """把 HTML 注释替换为等量空行，保持行号不变。"""
    out = []
    in_comment = False
    for line in text.splitlines():
        if in_comment:
            if '-->' in line:
                in_comment = False
                line = line.split('-->', 1)[1]
            else:
                out.append('')
                continue
        while '<!--' in line:
            before, _, rest = line.partition('<!--')
            if '-->' in rest:
                line = before + rest.split('-->', 1)[1]
            else:
                line = before
                in_comment = True
                break
        out.append(line)
    return out


def normalize_title(title):
    return NUMBER_PREFIX_RE.sub('', title.replace('**', '').strip()).strip()


def title_matches(template_title, doc_title):
    """模板标题中的 {{占位}} 视为任意内容。"""
    pattern = re.escape(template_title)
    pattern = re.sub(r'\\\{\\\{[^}]*\\\}\\\}', '.+', pattern)
    return re.fullmatch(pattern, doc_title) is not None


class Section:
    def __init__(self, level, title, line, parent=None):
        self.level = level
        self.title = title
        self.line = line
        self.parent = parent
        self.children = []
        self.body = []          # (lineno, text)，只含本节直属行
        self.tables = []

    def walk(self):
        yield self
        for child in self.children:
            yield from child.walk()

    def has_content(self):
        if any(text.strip() for _, text in self.body):
            return True
        if any(rows for _, rows in self.tables):
            return True
        return any(child.has_content() for child in self.children)

    def section_text(self):
        return '\n'.join(text for _, text in self.body)


def parse_sections(body_lines, start_line):
    """把正文切成章节树；跳过 fenced code block 内的内容。"""
    root = Section(0, '', 0)
    current = root
    in_fence = False
    pending = []                                    # (lineno, text) 归属最近的标题
    for offset, raw in enumerate(body_lines):
        lineno = start_line + offset
        if FENCE_RE.match(raw):
            in_fence = not in_fence
            pending.append((lineno, ''))
            continue
        if in_fence:
            pending.append((lineno, ''))
            continue
        match = HEADING_RE.match(raw)
        if match:
            level = len(match.group(1))
            title = normalize_title(match.group(2))
            while current.level >= level and current.parent is not None:
                current = current.parent
            node = Section(level, title, lineno, current)
            current.children.append(node)
            current = node
            pending = []
            continue
        pending.append((lineno, raw))
        current.body.append((lineno, raw))
    for section in root.walk():
        section.tables = extract_tables(section.body)
    return root


def extract_tables(body):
    """返回 [(起始行号, 列名列表, [行单元格...])]"""
    tables = []
    block = []
    for lineno, text in body + [(None, '')]:
        if text is not None and text.lstrip().startswith('|'):
            block.append((lineno, text.strip()))
            continue
        if len(block) >= 2:
            header = split_row(block[0][1])
            sep = split_row(block[1][1])
            if sep and all(set(cell) <= set('-: ') for cell in sep):
                rows = []
                for line_no, line in block[2:]:
                    cells = split_row(line)
                    if any(cell for cell in cells):
                        rows.append((line_no, cells))
                tables.append((block[0][0], header, rows))
        block = []
    return tables


def split_row(line):
    line = line.strip()
    if line.startswith('|'):
        line = line[1:]
    if line.endswith('|'):
        line = line[:-1]
    cells = []
    current = ''
    for char in line:
        if char == '\\':
            current += char
            continue
        if char == '|':
            cells.append(current.strip())
            current = ''
        else:
            current += char
    cells.append(current.strip())
    return [cell.replace('\\|', '|') for cell in cells]


# ---------------------------------------------------------------- 校验主体

class DocLinter:
    def __init__(self, path, gate=False):
        self.path = path
        self.rel = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
        self.gate = gate
        self.findings = []
        self.text = path.read_text(encoding='utf-8')
        self.meta, body, start = split_frontmatter(self.text)
        self.root = parse_sections(strip_comments(body), start)
        self.kind = self._kind()
        self.template = self._load_template()
        self.defined = {}

    # -- 基础设施

    def add(self, rule, line, message, level='error'):
        if not self.gate and level == 'error' and rule in SOFT_IN_DRAFT:
            level = 'warning'
        self.findings.append(Finding(rule, self.rel, line, message, level))

    def _kind(self):
        doc_type = self.meta.get('doc_type', '')
        level = self.meta.get('design_level') or None
        kind = (doc_type, level)
        if kind not in TEMPLATE_BY_KIND:
            self.findings.append(Finding('DOC-001', self.rel, 1,
                                         f'无法识别的 doc_type/design_level：{doc_type}/{level}', 'error'))
            return None
        return kind

    def _load_template(self):
        if not self.kind:
            return Section(0, '', 0)
        name = TEMPLATE_BY_KIND[self.kind]
        text = (TEMPLATES / name).read_text(encoding='utf-8')
        _, body, start = split_frontmatter(text)
        return parse_sections(strip_comments(body), start)

    def sections_by_title(self):
        return {section.title: section for section in self.root.walk() if section.title}

    # -- 规则

    def check_frontmatter(self):
        doc_type = self.kind[0] if self.kind else 'requirements'
        expected = RECOMMENDED_FIELDS.get(doc_type, ())
        for field in expected:
            if not self.meta.get(field):
                self.add('DOC-001', 1, f'frontmatter 缺少 {field}', 'error' if self.gate else 'warning')
        if self.meta.get('stakeholder') and self.meta['stakeholder'] not in STAKEHOLDER_IDS:
            allowed = ' / '.join(STAKEHOLDER_IDS)
            self.add('DOC-001', 1, f'stakeholder 必须是 manifest 登记的标识（{allowed}），当前为 {self.meta["stakeholder"]}')
        if self.meta.get('doc_id') and not re.fullmatch(r'[A-Z]+-\d{4}(?:-\d{2})?', self.meta['doc_id']):
            self.add('DOC-001', 1, f'doc_id 格式不合规：{self.meta["doc_id"]}')

    def check_sections(self):
        template_sections = [s for s in self.template.walk() if s.title and '{{' not in s.title]
        doc_sections = [s for s in self.root.walk() if s.title]
        matched = {}
        cursor = -1
        for tpl in template_sections:
            found = None
            for index, section in enumerate(doc_sections):
                if index <= cursor:
                    continue
                if section.level == tpl.level and title_matches(tpl.title, section.title):
                    found = (index, section)
                    break
            if not found:
                if tpl.title in DELETABLE_SECTIONS:
                    continue
                # 顺序错乱时给出更准确的提示
                later = [s for s in doc_sections if title_matches(tpl.title, s.title)]
                if later:
                    self.add('SEC-002', later[0].line,
                             f'章节「{tpl.title}」位置与模板不一致（模板中位于「{self._prev_title(tpl)}」之后）')
                else:
                    self.add('SEC-001', 1, f'缺少模板要求的章节「{"#" * tpl.level} {tpl.title}」')
                continue
            index, section = found
            cursor = index
            matched[tpl.title] = section

        for title, section in matched.items():
            tpl = next(s for s in template_sections if s.title == title)
            self.check_section_table(tpl, section)
            if not section.has_content():
                self.add('SEC-003', section.line, f'章节「{title}」为空（无内容请写「不适用：原因」）')

    def _prev_title(self, tpl):
        previous = ''
        for section in self.template.walk():
            if section is tpl:
                return previous
            if section.title and '{{' not in section.title:
                previous = section.title
        return previous

    def check_section_table(self, tpl, section):
        if not tpl.tables:
            return
        expected = [normalize_columns(header) for _, header, _ in tpl.tables]
        actual = [normalize_columns(header) for _, header, _ in section.tables]
        for columns in expected:
            if columns not in actual:
                self.add('TBL-001', section.line,
                         f'章节「{section.title}」的表格列与模板不一致：应为 [{" | ".join(columns)}]，'
                         f'实际 [{" | ".join(actual[0]) if actual else "无表格"}]')

    def check_cells(self):
        for section in self.root.walk():
            for _, header, rows in section.tables:
                for lineno, cells in rows:
                    for index, cell in enumerate(cells[:len(header)]):
                        if index == 0 and not cell:
                            continue
                        if header[index] in OPTIONAL_COLUMNS:
                            continue
                        if cell:
                            continue
                        self.add('TBL-002', lineno,
                                 f'章节「{section.title}」列「{header[index]}」为空', 'error')

    def check_ids(self):
        definition_map = ID_SECTIONS.get(self.kind, {})
        # 文档自身的 doc_id 也是可被引用的定义（架构的「对应模块设计」列就引用它）
        doc_id = self.meta.get('doc_id', '')
        if doc_id:
            self.defined[doc_id] = (self.rel, 1)
        for section in self.root.walk():
            for key, (prefix, width) in definition_map.items():
                if not section.title.startswith(key):
                    continue
                # 定义可能落在子章节（如「非功能需求」下按子类分表）
                for scope in [section] + list(section.walk())[1:]:
                    for _, header, rows in scope.tables:
                        for lineno, cells in rows:
                            if not cells or not cells[0]:
                                continue
                            ident = cells[0]
                            if not re.fullmatch(rf'{prefix}-\d{{{width}}}(?:-\d{{2}})?', ident):
                                self.add('ID-001', lineno,
                                         f'{prefix} 编号格式不合规：{ident}（应为 {prefix}-{"0" * width} 形式）')
                                continue
                            self.defined.setdefault(ident, (self.rel, lineno))
                            if ident in self._seen_ids:
                                self.add('ID-002', lineno,
                                         f'{ident} 重复定义（首次出现于第 {self._seen_ids[ident]} 行）')
                            else:
                                self._seen_ids[ident] = lineno
                            self._check_sequence(prefix, width, key, ident, lineno)

    def _check_sequence(self, prefix, width, scope, ident, lineno):
        bucket = self._seq.setdefault(scope, [])
        number = int(ident[len(prefix) + 1:len(prefix) + 1 + width])
        bucket.append((number, ident, lineno))

    def check_sequence_gaps(self):
        for scope, items in getattr(self, '_seq', {}).items():
            numbers = sorted(n for n, _, _ in items)
            if not numbers:
                continue
            expected = list(range(1, numbers[-1] + 1))
            missing = [n for n in expected if n not in numbers]
            if missing:
                preview = '、'.join(f'{items[0][1].split("-")[0]}-{n:0{len(str(items[0][1].split("-")[1]))}d}'
                                    for n in missing[:5])
                self.add('ID-003', items[-1][2], f'「{scope}」编号不连续，缺 {preview}')

    def check_references(self):
        """收集引用：表格首列是定义，其余单元格与正文才是引用。"""
        for section in self.root.walk():
            for _, header, rows in section.tables:
                for lineno, cells in rows:
                    for index, cell in enumerate(cells):
                        if index == 0:
                            continue
                        self._collect_refs(cell, section.title, lineno)
            for lineno, text in section.body:
                if text.lstrip().startswith('|'):
                    continue
                self._collect_refs(text, section.title, lineno)

    def _collect_refs(self, text, section_title, lineno):
        for match in ID_RE.finditer(text):
            prefix = match.group(1)
            if prefix not in PREFIX_HOME:
                continue
            ident = f'{prefix}-{match.group(2)}'
            if match.group(3):
                ident += f'-{match.group(3)}'
            self._refs.setdefault(ident, []).append((section_title, lineno))

    def check_placeholders(self):
        for section in self.root.walk():
            for lineno, text in section.body:
                for pattern in PLACEHOLDER_PATTERNS:
                    hit = pattern.search(text)
                    if hit:
                        self.add('CTX-001', lineno, f'残留模板占位符「{hit.group(0)}」')
                        break

    def check_vague_terms(self):
        for section in self.root.walk():
            if any(section.title.startswith(prefix) for prefix in VAGUE_EXEMPT_SECTIONS):
                continue
            for lineno, text in section.body:
                for term in VAGUE_TERMS:
                    if term in text:
                        self.add('CTX-002', lineno, f'模糊表述「{term}」，改为可判定的表述或移入「待确认问题」')
                        break

    def check_checklist(self):
        for section in self.root.walk():
            if '完成度自检' not in section.title:
                continue
            for lineno, text in section.body:
                match = CHECKBOX_RE.match(text)
                if match and match.group(1) == ' ':
                    self.add('CHK-001', lineno, f'完成度自检未勾选：{match.group(2).strip()}')

    def check_gate_status(self):
        if not self.gate:
            return
        if self.kind in UNGATED_KINDS:
            return
        status = self.meta.get('status', '')
        if status != 'confirmed':
            self.add('DOC-002', 1, f'门禁要求 status=confirmed，当前为 {status or "空"}')
        if not self.meta.get('confirmed_by'):
            self.add('DOC-002', 1, f'门禁要求 confirmed_by 已填写（登记标识：{PRIMARY_STAKEHOLDER}）')
        if not self.meta.get('confirmed_at'):
            self.add('DOC-002', 1, '门禁要求 confirmed_at 已填写')
        commit = self.meta.get('confirmed_commit', '')
        if not re.fullmatch(r'[0-9a-fA-F]{7,40}', commit or ''):
            self.add('DOC-002', 1,
                     f'门禁要求 confirmed_commit 锚定确认时的提交号（git rev-parse --short HEAD），当前为 {commit or "空"}')
        if self.kind and self.kind[0] == 'requirements':
            for section in self.root.walk():
                if not section.title.startswith('待确认问题'):
                    continue
                for _, header, rows in section.tables:
                    if '状态' not in header:
                        continue
                    status_index = header.index('状态')
                    for lineno, cells in rows:
                        value = cells[status_index] if status_index < len(cells) else ''
                        if value and value not in ('closed', 'deferred'):
                            self.add('DOC-002', lineno, f'待确认问题仍为 {value}，门禁前必须 closed 或 deferred')

    def check_architecture_extras(self):
        """架构文档特有：ADR 表项必须有正文小节。"""
        if self.kind != ('design', 'architecture'):
            return
        adr_table = []
        detail = set()
        for section in self.root.walk():
            if section.title.startswith('架构决策记录'):
                for index, (_, header, rows) in enumerate(section.tables):
                    if index == 0:
                        adr_table = [(lineno, cells[0]) for lineno, cells in rows if cells and cells[0]]
                    else:
                        adr_table = []
            if re.match(r'^ADR-\d{3}[:：]', section.title):
                detail.add(section.title[:7])
        for lineno, ident in adr_table:
            if ident not in detail and self.meta.get('status') == 'confirmed':
                self.add('GRP-003', lineno, f'{ident} 在摘要表中，但缺少对应的「### {ident}：标题」正文小节')

    def check_file_order(self):
        self._seq = {}
        self._refs = {}
        self._seen_ids = {}
        self.check_frontmatter()
        if not self.kind:
            return
        self.check_sections()
        self.check_cells()
        self.check_ids()
        self.check_sequence_gaps()
        self.check_references()
        self.check_placeholders()
        self.check_vague_terms()
        self.check_checklist()
        self.check_gate_status()
        self.check_architecture_extras()


# draft 模式下这些规则降级为 warning：未完成的草稿只提示，不拦截
SOFT_IN_DRAFT = {'TBL-002', 'SEC-003', 'CHK-001', 'DOC-002', 'GRP-003', 'ID-003', 'CTX-002'}


def normalize_columns(header):
    return [cell.replace('**', '').strip() for cell in header]


# ---------------------------------------------------------------- 跨文档校验

def cross_check(docs):
    """需求 → 架构 → 实现设计 的覆盖关系。"""
    by_kind = {}
    for linter in docs:
        if linter.kind:
            by_kind.setdefault(linter.kind, []).append(linter)

    requirements = by_kind.get(('requirements', None), [])
    architecture = by_kind.get(('design', 'architecture'), [])
    implementations = by_kind.get(('design', 'implementation'), [])

    findings = []
    req = requirements[0] if requirements else None
    arch = architecture[0] if architecture else None

    def add(rule, path, line, message, level='error'):
        findings.append(Finding(rule, path, line, message, level))

    # 引用解析：本文件没定义，就看同批文档里有没有定义；归属文档未提供时只提示
    home_available = {kind[0] if kind[1] is None else kind[1]: True for kind in by_kind}
    all_defined = set()
    for linter in docs:
        all_defined |= set(linter.defined)
    for linter in docs:
        for ident, occurrences in linter._refs.items():
            if ident in linter.defined or ident in all_defined:
                continue
            prefix = ident.split('-')[0]
            home = PREFIX_HOME.get(prefix)
            section_title, lineno = occurrences[0]
            if home in home_available:
                add('REF-001', linter.rel, lineno,
                    f'{ident} 在「{section_title}」中被引用，但本批文档中没有任何地方定义它')
            else:
                add('REF-002', linter.rel, lineno,
                    f'{ident} 归属{home}文档，本次未提供该文档，无法校验', 'warning')

    if req and arch:
        req_ids = set(req.defined)
        for prefix, title in (('FR', '需求追溯'), ('NFR', '非功能需求落实'), ('C', '约束落实')):
            covered = set()
            for section in arch.root.walk():
                if not section.title.startswith(title):
                    continue
                for _, header, rows in section.tables:
                    if not header or 'ID' not in header[0].upper():
                        continue
                    for _, cells in rows:
                        if cells and cells[0]:
                            covered.add(cells[0])
            missing = sorted(ident for ident in req_ids if ident.startswith(f'{prefix}-') and ident not in covered)
            extra = sorted(ident for ident in covered if ident.startswith(f'{prefix}-') and ident not in req_ids)
            for ident in missing:
                add('GRP-001', arch.rel, 1, f'{ident} 在需求中已定义，架构文档「{title}」未覆盖')
            for ident in extra:
                add('GRP-001', arch.rel, 1, f'{ident} 出现在架构「{title}」，但需求文档中不存在')

    if arch and implementations:
        arch_components = set()
        for section in arch.root.walk():
            if not section.title.startswith('总体架构'):
                continue
            for _, header, rows in section.tables:
                for _, cells in rows:
                    if len(cells) >= 5 and cells[0].startswith('CMP-'):
                        arch_components.add(cells[0])
        for impl in implementations:
            covered = set()
            for section in impl.root.walk():
                texts = [text for _, text in section.body]
                for _, _, rows in section.tables:
                    for _, cells in rows:
                        texts.extend(cells)
                for text in texts:
                    covered.update(re.findall(r'CMP-\d{3}', text))
            for ident in sorted(arch_components - covered):
                add('GRP-002', impl.rel, 1, f'架构组件 {ident} 未在实现设计中出现')
            for ident in sorted(covered - arch_components):
                add('GRP-002', impl.rel, 1, f'实现设计引用的 {ident} 在架构「总体架构」中不存在')

    for impl in implementations:
        codes = set()
        for section in impl.root.walk():
            if '错误码' not in section.title:
                continue
            for _, header, rows in section.tables:
                for _, cells in rows:
                    if cells and cells[0]:
                        codes.add(cells[0])
        for section in impl.root.walk():
            if not section.title.startswith('接口契约'):
                continue
            # 契约表在「接口契约」的子节（跨层命令 / 核心层接口等）里，必须连同子节一起检查；
            # 只看父节 tables 会让 GRP-004 永不触发（自测曾因此长期假通过）。
            scopes = [section] + list(section.walk())[1:]
            for scope in scopes:
                for _, header, rows in scope.tables:
                    if '错误码' not in header:
                        continue
                    index = header.index('错误码')
                    for lineno, cells in rows:
                        if index >= len(cells) or not cells[index]:
                            continue
                        for token in re.split(r'[,，、/\s]+', cells[index]):
                            if not token or token in ('无', '—', '-'):
                                continue
                            if token.upper() not in {code.upper() for code in codes} and not token.isdigit():
                                add('GRP-004', impl.rel, lineno,
                                    f'接口契约引用的错误码 {token} 未在「错误码与配置」登记')
    return findings


def default_targets():
    """正式文档只放 docs/；无编号前缀的文件（如 README.md）不是交付物，不参与校验。"""
    if not DOCS.is_dir():
        return []
    return sorted(path for path in DOCS.glob('*.md') if DOC_FILE_RE.match(path.name))


def main():
    parser = argparse.ArgumentParser(description='校验需求 / 设计正式文档是否符合模板与追溯要求')
    parser.add_argument('paths', nargs='*', help='待检查文件；缺省检查 tasks/active 下所有正式文档')
    parser.add_argument('--gate', action='store_true', help='门禁模式：所有规则按 error 处理')
    parser.add_argument('--respect-status', action='store_true',
                        help='status 为 confirmed 的文档自动按门禁标准检查，草稿只提示')
    parser.add_argument('--json', action='store_true', help='输出 JSON')
    parser.add_argument('--quiet', action='store_true', help='无问题时静默')
    parser.add_argument('--list-rules', action='store_true', help='列出规则说明')
    args = parser.parse_args()

    if args.list_rules:
        print(RULE_HELP.strip())
        return 0

    paths = [Path(p).resolve() for p in args.paths] if args.paths else default_targets()
    if not paths:
        if not args.quiet:
            print('没有待检查的文档（docs/ 下无带两位数字前缀的 Markdown）')
        return 0

    docs = []
    findings = []
    for path in paths:
        if not path.is_file():
            print(f'ERROR 文件不存在：{path}', file=sys.stderr)
            return 2
        linter = DocLinter(path, gate=args.gate)
        if args.respect_status and linter.meta.get('status') == 'confirmed':
            linter.gate = True
        linter.check_file_order()
        docs.append(linter)
        findings.extend(linter.findings)

    findings.extend(cross_check(docs))
    findings.sort(key=lambda f: (str(f.path), f.line, f.rule))

    if args.json:
        print(json.dumps([f.as_dict() for f in findings], ensure_ascii=False, indent=2))
    else:
        for finding in findings:
            print(f'{finding.level.upper():7} [{finding.rule}] {finding.path}:{finding.line} {finding.message}')

    errors = [f for f in findings if f.level == 'error']
    if not args.json and not args.quiet:
        print(f'\n检查 {len(docs)} 个文档：{len(errors)} 个 error，{len(findings) - len(errors)} 个 warning')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
