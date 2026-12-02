//! 快捷命令仓储（CMP-011）。
//!
//! Ref: TASK-0024 / FR-025、FR-027
//! Ref: DD-0001 4.1.5「配置仓储」、4.3.6「危险模式表」、5.1 API-054 至 API-057
//!
//! `snippets.json` 只由本仓储写入；落盘与连接库共用单写者队列与原子替换。
//! 危险标记只在保存与加载时按模式表重算，不接受用户输入；文件损坏时回退空集并保留备份。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};

use regex::Regex;
use serde_json::Value;

use crate::error::{AppError, ErrorCode};
use crate::util::uuid_v4;

use super::model::{QuickCommand, SnippetsFile};
use super::store::{backup_file, write_json_atomic, ConfigProblem};

/// 快捷命令库文件名。
pub const SNIPPET_FILE_NAME: &str = "snippets.json";
/// 损坏或版本过高时保留的备份文件名。
pub const SNIPPET_BACKUP_NAME: &str = "snippets.json.bak";
/// `snippets.json` 的当前结构版本。
pub const SCHEMA_VERSION: u32 = 1;

/// 危险模式表，与 `DD-0001` 4.3.6 的六项一一对应：说明与匹配规则。
const DANGER_PATTERNS: [(&str, &str); 6] = [
    ("rm -rf", r"rm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+"),
    ("mkfs", r"\bmkfs(\.[a-z0-9]+)?\b"),
    ("dd", r"\bdd\s+.*\bof=/dev/"),
    ("reboot", r"(^|[;&\|]\s*)reboot\b"),
    ("shutdown", r"(^|[;&\|]\s*)shutdown\b"),
    ("systemctl stop", r"systemctl\s+stop\b"),
];

/// `load` 的结果：仓储句柄与启动期问题列表。
pub struct SnippetLoadOutcome {
    /// 仓储句柄
    pub store: SnippetStore,
    /// 启动期问题，按发现顺序记录
    pub problems: Vec<ConfigProblem>,
}

struct Inner {
    data: SnippetsFile,
    /// 版本高于当前版本时为真：允许读，拒绝任何写入
    read_only: bool,
}

/// 快捷命令仓储。
pub struct SnippetStore {
    path: PathBuf,
    inner: RwLock<Inner>,
    writer: Mutex<()>,
}

impl SnippetStore {
    /// 从数据目录加载。文件不存在时写默认值；损坏时备份后回退空集。
    ///
    /// 单条命令的名称非法或标识为空时只丢弃该条并记一条问题，
    /// 不牵连其余条目；每次加载都会重算危险标记并归一排序。
    ///
    /// # 参数
    ///
    /// - `dir`：数据目录
    ///
    /// # 返回
    ///
    /// 仓储句柄与启动期问题列表；目录不可写时返回 `E-PLAT-*` 类错误。
    pub fn load(dir: impl Into<PathBuf>) -> Result<SnippetLoadOutcome, AppError> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("创建配置目录 {} 失败：{error}", dir.display()))
        })?;
        let path = dir.join(SNIPPET_FILE_NAME);
        let mut problems = Vec::new();

        if !path.exists() {
            let data = default_file();
            let store = Self::new(path, data.clone(), false);
            if let Err(error) = store.persist(&data) {
                problems.push(problem(
                    ErrorCode::CfgWriteFailed,
                    format!("写入默认快捷命令配置失败：{}", error.message),
                ));
            }
            return Ok(SnippetLoadOutcome { store, problems });
        }

        let raw = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                problems.push(problem(
                    ErrorCode::CfgFileCorrupted,
                    format!("读取 {} 失败：{error}", path.display()),
                ));
                let store = Self::new(path, default_file(), true);
                return Ok(SnippetLoadOutcome { store, problems });
            }
        };

        let value: Value = match serde_json::from_slice(&raw) {
            Ok(value) => value,
            Err(error) => {
                let backup = backup_file(&path, SNIPPET_BACKUP_NAME);
                problems.push(problem_with_backup(
                    ErrorCode::CfgFileCorrupted,
                    format!("解析 {} 失败：{error}；已备份并回退空集", path.display()),
                    backup,
                ));
                let store = Self::new(path, default_file(), false);
                return Ok(SnippetLoadOutcome { store, problems });
            }
        };

        let version = value
            .get("schema_version")
            .and_then(Value::as_u64)
            .map(|value| u32::try_from(value).unwrap_or(u32::MAX))
            .unwrap_or(0);

        if version > SCHEMA_VERSION {
            problems.push(problem(
                ErrorCode::CfgMigrationFailed,
                format!(
                    "{} 的结构版本 {version} 高于当前支持的 {SCHEMA_VERSION}，按只读方式启动",
                    path.display()
                ),
            ));
            let store = Self::new(path, default_file(), true);
            return Ok(SnippetLoadOutcome { store, problems });
        }

        match serde_json::from_value::<SnippetsFile>(value) {
            Ok(data) => {
                let data = sanitize(data, &mut problems);
                Ok(SnippetLoadOutcome {
                    store: Self::new(path, data, false),
                    problems,
                })
            }
            Err(error) => {
                let backup = backup_file(&path, SNIPPET_BACKUP_NAME);
                problems.push(problem_with_backup(
                    ErrorCode::CfgFileCorrupted,
                    format!("结构不符合当前模型：{error}；已备份并回退空集"),
                    backup,
                ));
                Ok(SnippetLoadOutcome {
                    store: Self::new(path, default_file(), false),
                    problems,
                })
            }
        }
    }

    fn new(path: PathBuf, data: SnippetsFile, read_only: bool) -> Self {
        Self {
            path,
            inner: RwLock::new(Inner { data, read_only }),
            writer: Mutex::new(()),
        }
    }

    /// 配置文件路径，供设置页与诊断使用。
    pub fn file_path(&self) -> &Path {
        &self.path
    }

    /// 是否因版本过新而只读。
    pub fn is_read_only(&self) -> bool {
        read_lock(&self.inner).read_only
    }

    /// 列出快捷命令，按分组与组内顺序排列。
    ///
    /// # 参数
    ///
    /// - `group`：`None` 取全部；`Some("")` 只取未分组；`Some(名称)` 精确匹配该分组
    ///
    /// # 返回
    ///
    /// 排序后的命令副本；调用方修改不会影响仓储。顺序为先按分组（未分组在最前，
    /// 其余按分组名），再按组内 `order`，最后按名称。
    pub fn list(&self, group: Option<&str>) -> Vec<QuickCommand> {
        let inner = read_lock(&self.inner);
        let mut rows: Vec<QuickCommand> = inner
            .data
            .commands
            .iter()
            .filter(|item| matches_group(item, group))
            .cloned()
            .collect();
        rows.sort_by(|left, right| {
            group_sort_key(left.group.as_deref())
                .cmp(&group_sort_key(right.group.as_deref()))
                .then_with(|| left.order.cmp(&right.order))
                .then_with(|| left.name.cmp(&right.name))
        });
        rows
    }

    /// 保存一条快捷命令，返回命令标识。
    ///
    /// 名称去空白后不能为空，同一分组内不能重名；`danger` 按危险模式表重算。
    /// 新建时标识为空则生成 UUIDv4；更新时保留原标识与组内位置，跨组则排到目标组末尾。
    ///
    /// # 参数
    ///
    /// - `command`：待保存的命令；`order` 由仓储决定
    /// - `is_new`：是否为新建
    ///
    /// # 返回
    ///
    /// 保存后的命令标识；校验失败返回 `E-CFG-004`。
    pub fn save(&self, command: QuickCommand, is_new: bool) -> Result<String, AppError> {
        self.mutate(|data| {
            let normalized = normalize(command);
            let others: Vec<QuickCommand> = data
                .commands
                .iter()
                .filter(|item| is_new || item.id != normalized.id)
                .cloned()
                .collect();
            validate(&normalized, &others)?;

            if is_new {
                let mut created = normalized;
                if created.id.trim().is_empty() {
                    created.id = uuid_v4();
                }
                if data.commands.iter().any(|item| item.id == created.id) {
                    return Err(field_error("标识已存在，不能作为新命令保存", "snippet.id"));
                }
                created.order = next_order(data, created.group.as_deref());
                let id = created.id.clone();
                data.commands.push(created);
                normalize_orders(data);
                return Ok(id);
            }

            let index = data
                .commands
                .iter()
                .position(|item| item.id == normalized.id)
                .ok_or_else(|| missing_command(&normalized.id))?;
            let existing = data.commands[index].clone();
            let mut updated = normalized;
            updated.id = existing.id.clone();
            if existing.group == updated.group {
                updated.order = existing.order;
            } else {
                updated.order = next_order(data, updated.group.as_deref());
            }
            let id = updated.id.clone();
            data.commands[index] = updated;
            normalize_orders(data);
            Ok(id)
        })
    }

    /// 删除一条快捷命令；标识不存在视为成功（幂等）。
    ///
    /// # 参数
    ///
    /// - `id`：命令标识
    ///
    /// # 返回
    ///
    /// 成功返回空；只读或写盘失败返回对应错误。
    pub fn delete(&self, id: &str) -> Result<(), AppError> {
        self.mutate(|data| {
            data.commands.retain(|item| item.id != id);
            normalize_orders(data);
            Ok(())
        })
    }

    /// 把命令移动到目标分组的指定位置，跨组与组内排序共用。
    ///
    /// # 参数
    ///
    /// - `id`：命令标识
    /// - `group`：目标分组；`Some("")` 表示未分组
    /// - `index`：目标组内的插入位置，超出范围时排到末尾
    ///
    /// # 返回
    ///
    /// 成功返回空；命令不存在返回 `E-CFG-004`。
    pub fn reorder(&self, id: &str, group: Option<&str>, index: usize) -> Result<(), AppError> {
        let target = normalize_group(group);
        self.mutate(|data| {
            let position = data
                .commands
                .iter()
                .position(|item| item.id == id)
                .ok_or_else(|| missing_command(id))?;
            let mut moving = data.commands.remove(position);
            moving.group = target;
            let mut siblings: Vec<usize> = data
                .commands
                .iter()
                .enumerate()
                .filter(|(_, item)| item.group == moving.group)
                .map(|(position, _)| position)
                .collect();
            siblings.sort_by_key(|position| data.commands[*position].order);
            let insert_at = index.min(siblings.len());
            for (rank, position) in siblings.iter().enumerate() {
                let order = if rank < insert_at { rank } else { rank + 1 };
                data.commands[*position].order = i64::try_from(order).unwrap_or(i64::MAX);
            }
            moving.order = i64::try_from(insert_at).unwrap_or(i64::MAX);
            data.commands.push(moving);
            normalize_orders(data);
            Ok(())
        })
    }

    /// 所有写操作的唯一入口：串行、先落盘再改内存。
    fn mutate<T>(
        &self,
        apply: impl FnOnce(&mut SnippetsFile) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let _writer = lock(&self.writer);
        let mut draft = {
            let inner = read_lock(&self.inner);
            if inner.read_only {
                return Err(AppError::new(ErrorCode::CfgMigrationFailed)
                    .with_message("快捷命令配置版本高于当前版本，已按只读方式运行")
                    .with_hint("升级应用后再修改快捷命令"));
            }
            inner.data.clone()
        };
        let result = apply(&mut draft)?;
        draft.schema_version = SCHEMA_VERSION;
        self.persist(&draft)?;
        write_lock(&self.inner).data = draft;
        Ok(result)
    }

    fn persist(&self, data: &SnippetsFile) -> Result<(), AppError> {
        let value = serde_json::to_value(data).map_err(|error| {
            AppError::new(ErrorCode::CfgWriteFailed)
                .with_detail(format!("序列化快捷命令配置失败：{error}"))
        })?;
        write_json_atomic(&self.path, &value).map_err(|error| {
            AppError::new(ErrorCode::CfgWriteFailed).with_detail(format!(
                "写入 {} 失败：{}",
                self.path.display(),
                error.detail.as_deref().unwrap_or(error.message.as_str())
            ))
        })
    }
}

/// 判断命令正文是否命中危险模式表。
///
/// 口径与 `DD-0001` 4.3.6 一致：大小写不敏感、逐行匹配、任一行命中即整条标记，
/// 不做变量展开与转义还原。
///
/// # 参数
///
/// - `content`：命令全文
///
/// # 返回
///
/// 命中任意危险模式时为 `true`
pub fn is_dangerous(content: &str) -> bool {
    let patterns = danger_patterns();
    content
        .lines()
        .any(|line| patterns.iter().any(|(pattern, _)| pattern.is_match(line)))
}

/// 返回命中的危险模式说明，供界面提示；未命中时为空数组。
///
/// # 参数
///
/// - `content`：命令全文
///
/// # 返回
///
/// 与 `DD-0001` 4.3.6 表内说明一致的名称集合，按表内顺序去重
pub fn danger_tags(content: &str) -> Vec<&'static str> {
    let patterns = danger_patterns();
    let mut tags: Vec<&'static str> = Vec::new();
    for (pattern, label) in patterns.iter() {
        let hit = content.lines().any(|line| pattern.is_match(line));
        if hit && !tags.contains(label) {
            tags.push(*label);
        }
    }
    tags
}

/// 延迟编译危险模式表；六个正则只编译一次。
fn danger_patterns() -> &'static [(Regex, &'static str)] {
    static PATTERNS: OnceLock<Vec<(Regex, &'static str)>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        DANGER_PATTERNS
            .iter()
            .map(|(label, pattern)| {
                let compiled = regex::RegexBuilder::new(pattern)
                    .case_insensitive(true)
                    .build()
                    .expect("危险模式正则必须是合法表达式");
                (compiled, *label)
            })
            .collect()
    })
}

/// 分组排序键：未分组排在最前，其余按分组名。
fn group_sort_key(group: Option<&str>) -> (u8, &str) {
    match group {
        None => (0, ""),
        Some(name) => (1, name),
    }
}

/// 分组过滤；`Some("")` 匹配未分组。
fn matches_group(item: &QuickCommand, group: Option<&str>) -> bool {
    match group {
        None => true,
        Some(name) => match item.group.as_deref() {
            None => name.is_empty(),
            Some(current) => current == name,
        },
    }
}

/// 归一名称与分组：名称去首尾空白，空分组记为 `None`。
fn normalize(command: QuickCommand) -> QuickCommand {
    let mut normalized = command;
    normalized.name = normalized.name.trim().to_owned();
    normalized.group = normalize_group(normalized.group.as_deref());
    normalized.danger = is_dangerous(&normalized.content);
    normalized
}

/// 分组去空白；空值表示未分组。
fn normalize_group(group: Option<&str>) -> Option<String> {
    let trimmed = group.map(str::trim).unwrap_or_default();
    if trimmed.is_empty() {
        return None;
    }
    Some(trimmed.to_owned())
}

/// 校验名称与组内重名。
fn validate(command: &QuickCommand, others: &[QuickCommand]) -> Result<(), AppError> {
    if command.name.is_empty() {
        return Err(field_error("快捷命令名称不能为空", "snippet.name"));
    }
    let duplicated = others
        .iter()
        .any(|item| item.group == command.group && item.name == command.name);
    if duplicated {
        return Err(field_error(
            "同一分组内快捷命令名称不能重复",
            "snippet.name",
        ));
    }
    Ok(())
}

/// 组内下一个排序号。
fn next_order(data: &SnippetsFile, group: Option<&str>) -> i64 {
    data.commands
        .iter()
        .filter(|item| item.group.as_deref() == group)
        .map(|item| item.order)
        .max()
        .map(|order| order.saturating_add(1))
        .unwrap_or_default()
}

/// 每个分组内按当前顺序重排为 0 起连续；同序号时按名称稳定排序。
fn normalize_orders(data: &mut SnippetsFile) {
    let mut groups: Vec<Option<String>> = Vec::new();
    for item in &data.commands {
        if !groups.contains(&item.group) {
            groups.push(item.group.clone());
        }
    }
    for group in groups {
        let mut positions: Vec<usize> = data
            .commands
            .iter()
            .enumerate()
            .filter(|(_, item)| item.group == group)
            .map(|(position, _)| position)
            .collect();
        positions.sort_by(|left, right| {
            let left_item = &data.commands[*left];
            let right_item = &data.commands[*right];
            left_item
                .order
                .cmp(&right_item.order)
                .then_with(|| left_item.name.cmp(&right_item.name))
        });
        for (order, position) in positions.into_iter().enumerate() {
            data.commands[position].order = i64::try_from(order).unwrap_or(i64::MAX);
        }
    }
}

/// 加载时逐条清理：丢弃空标识或空名称的条目，重算危险标记并归一排序。
fn sanitize(mut data: SnippetsFile, problems: &mut Vec<ConfigProblem>) -> SnippetsFile {
    let mut kept: Vec<QuickCommand> = Vec::new();
    for command in data.commands.drain(..) {
        if command.id.trim().is_empty() {
            problems.push(problem(
                ErrorCode::CfgEntryInvalid,
                "丢弃缺少标识的快捷命令".to_owned(),
            ));
            continue;
        }
        let normalized = normalize(command);
        if normalized.name.is_empty() {
            problems.push(problem(
                ErrorCode::CfgEntryInvalid,
                format!("丢弃缺少名称的快捷命令：{}", normalized.id),
            ));
            continue;
        }
        kept.push(normalized);
    }
    data.commands = kept;
    data.schema_version = SCHEMA_VERSION;
    normalize_orders(&mut data);
    data
}

fn default_file() -> SnippetsFile {
    SnippetsFile {
        schema_version: SCHEMA_VERSION,
        commands: Vec::new(),
    }
}

fn missing_command(id: &str) -> AppError {
    field_error(format!("快捷命令不存在：{id}"), "snippet.id")
}

fn field_error(message: impl Into<String>, field: &str) -> AppError {
    AppError::new(ErrorCode::CfgEntryInvalid)
        .with_message(message)
        .with_hint_ref(field)
}

fn problem(code: ErrorCode, message: String) -> ConfigProblem {
    ConfigProblem {
        code,
        message,
        backup: None,
    }
}

fn problem_with_backup(code: ErrorCode, message: String, backup: Option<PathBuf>) -> ConfigProblem {
    ConfigProblem {
        code,
        message,
        backup,
    }
}

fn read_lock(lock: &RwLock<Inner>) -> std::sync::RwLockReadGuard<'_, Inner> {
    lock.read().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn write_lock(lock: &RwLock<Inner>) -> std::sync::RwLockWriteGuard<'_, Inner> {
    lock.write()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn lock(mutex: &Mutex<()>) -> std::sync::MutexGuard<'_, ()> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command(name: &str, content: &str, group: Option<&str>) -> QuickCommand {
        QuickCommand {
            id: String::new(),
            name: name.to_owned(),
            content: content.to_owned(),
            group: group.map(str::to_owned),
            order: 0,
            danger: false,
        }
    }

    fn store() -> (tempfile::TempDir, SnippetStore) {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let outcome = SnippetStore::load(dir.path()).expect("加载必须成功");
        (dir, outcome.store)
    }

    #[test]
    fn should_create_default_file_when_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let outcome = SnippetStore::load(dir.path()).expect("加载");
        assert!(outcome.problems.is_empty());
        let path = dir.path().join(SNIPPET_FILE_NAME);
        assert!(path.exists(), "应写出默认文件");
        let value: Value =
            serde_json::from_slice(&fs::read(&path).expect("应可读取")).expect("应为合法 JSON");
        assert_eq!(value["schema_version"], SCHEMA_VERSION);
    }

    #[test]
    fn should_persist_multiline_content_and_order() {
        let (dir, store) = store();
        let first = store
            .save(
                command("重启 nginx", "sudo systemctl restart nginx", Some("运维")),
                true,
            )
            .expect("新建");
        let multiline = "tail -n 100\n\ttail -f x.log\r\necho done";
        store
            .save(command("看日志", multiline, Some("运维")), true)
            .expect("新建");

        drop(store);
        let rows = SnippetStore::load(dir.path())
            .expect("重新加载")
            .store
            .list(None);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].id, first);
        assert_eq!(rows[1].content, multiline, "制表符与 CRLF 必须逐字节保留");
        assert_eq!(rows[0].order, 0);
        assert_eq!(rows[1].order, 1);
    }

    #[test]
    fn should_sort_by_group_then_order() {
        let (_dir, store) = store();
        store
            .save(command("后建分组", "uptime", Some("beta")), true)
            .expect("beta");
        store
            .save(command("未分组命令", "date", None), true)
            .expect("未分组");
        store
            .save(command("先建分组", "df -h", Some("alpha")), true)
            .expect("alpha");

        let rows = store.list(None);
        let names: Vec<&str> = rows.iter().map(|row| row.name.as_str()).collect();
        assert_eq!(names, vec!["未分组命令", "先建分组", "后建分组"]);
    }

    #[test]
    fn should_reject_empty_name() {
        let (_dir, store) = store();
        let error = store
            .save(command("   ", "uptime", None), true)
            .expect_err("空名称应被拒绝");
        assert_eq!(error.code, "E-CFG-004");
        assert_eq!(error.hint_ref.as_deref(), Some("snippet.name"));
        assert!(store.list(None).is_empty(), "拒绝时不得写入");
    }

    #[test]
    fn should_reject_duplicate_name_in_same_group() {
        let (_dir, store) = store();
        store
            .save(command("uptime", "uptime", Some("巡检")), true)
            .expect("首次保存");
        let error = store
            .save(command(" uptime ", "uptime -p", Some("巡检")), true)
            .expect_err("同组重名应被拒绝");
        assert_eq!(error.code, "E-CFG-004");
    }

    #[test]
    fn should_allow_same_name_in_other_group() {
        let (_dir, store) = store();
        store
            .save(command("uptime", "uptime", Some("巡检")), true)
            .expect("同组首次");
        store
            .save(command("uptime", "uptime", Some("其它")), true)
            .expect("不同组可同名");
        assert_eq!(store.list(None).len(), 2);
    }

    #[test]
    fn should_mark_danger_from_pattern_table() {
        let dangerous = [
            "rm -rf /tmp/x",
            "mkfs.ext4 /dev/sdb1",
            "dd if=a.img of=/dev/sda bs=4M",
            "reboot",
            "echo ok; shutdown -h now",
            "sudo systemctl stop nginx",
        ];
        for content in dangerous {
            assert!(is_dangerous(content), "应命中危险模式：{content}");
        }
        assert!(!is_dangerous("ls -al"), "普通命令不得标记");
        assert!(!is_dangerous("dd if=a.img of=/tmp/a.img"), "写文件不算危险");
        assert!(!is_dangerous("rmdir /tmp/x"), "普通删除命令不得标记");
        assert!(
            !is_dangerous("systemctl restart nginx"),
            "重启服务不算停服务"
        );
    }

    #[test]
    fn should_store_danger_flag_from_content() {
        let (_dir, store) = store();
        store
            .save(command("清理", "RM -RF /tmp/build", None), true)
            .expect("保存");
        let rows = store.list(None);
        assert!(rows[0].danger, "保存时应重算危险标记");
        assert_eq!(danger_tags("RM -RF /tmp/build"), vec!["rm -rf"]);
    }

    #[test]
    fn should_reorder_within_group_and_across_groups() {
        let (_dir, store) = store();
        let a = store
            .save(command("A", "a", Some("组一")), true)
            .expect("A");
        let b = store
            .save(command("B", "b", Some("组一")), true)
            .expect("B");
        let c = store
            .save(command("C", "c", Some("组一")), true)
            .expect("C");

        store.reorder(&c, Some("组一"), 0).expect("组内排序");
        let names: Vec<String> = store
            .list(Some("组一"))
            .iter()
            .map(|row| row.name.clone())
            .collect();
        assert_eq!(names, vec!["C", "A", "B"]);

        store.reorder(&c, Some("组一"), 2).expect("组内后移");
        let moved: Vec<String> = store
            .list(Some("组一"))
            .iter()
            .map(|row| row.name.clone())
            .collect();
        assert_eq!(moved, vec!["A", "B", "C"]);
        assert_eq!(store.list(Some("组一"))[2].order, 2, "后移后排到末尾");

        store.reorder(&a, Some("组二"), 0).expect("跨组移动");
        assert_eq!(store.list(Some("组二")).len(), 1);
        let remaining: Vec<String> = store
            .list(Some("组一"))
            .iter()
            .map(|row| row.name.clone())
            .collect();
        assert_eq!(remaining, vec!["B", "C"]);
        assert_eq!(store.list(Some("组一"))[0].order, 0);
        assert_eq!(store.list(Some("组一"))[1].order, 1);
        assert_eq!(b, store.list(Some("组一"))[0].id);
        assert_eq!(c, store.list(Some("组一"))[1].id);
    }

    #[test]
    fn should_keep_order_when_group_unchanged_and_append_when_moved() {
        let (_dir, store) = store();
        let first = store.save(command("A", "a", None), true).expect("A");
        store.save(command("B", "b", None), true).expect("B");

        let mut updated = store.list(None)[0].clone();
        updated.content = "a --help".to_owned();
        store.save(updated, false).expect("更新");
        assert_eq!(store.list(None)[0].id, first, "同组更新保留位置");
        assert_eq!(store.list(None)[0].content, "a --help");

        let mut moving = store.list(None)[0].clone();
        moving.group = Some("新组".to_owned());
        store.save(moving, false).expect("跨组更新");
        assert_eq!(store.list(Some("新组")).len(), 1);
        assert_eq!(store.list(Some(""))[0].name, "B");
    }

    #[test]
    fn should_delete_idempotently() {
        let (_dir, store) = store();
        let id = store.save(command("A", "a", None), true).expect("A");
        store.delete(&id).expect("删除");
        store.delete(&id).expect("重复删除视为成功");
        assert!(store.list(None).is_empty());
    }

    #[test]
    fn should_backup_corrupt_file_and_fall_back_empty() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(SNIPPET_FILE_NAME);
        fs::write(&path, b"{ not json").expect("写文件");

        let outcome = SnippetStore::load(dir.path()).expect("加载");
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgFileCorrupted));
        assert!(
            dir.path().join(SNIPPET_BACKUP_NAME).exists(),
            "应保留损坏文件"
        );
        assert!(outcome.store.list(None).is_empty(), "应回退空集");
    }

    #[test]
    fn should_drop_invalid_entries_on_load() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(SNIPPET_FILE_NAME);
        let data = serde_json::json!({
            "schema_version": SCHEMA_VERSION,
            "commands": [
                { "id": "keep", "name": "保留", "content": "uptime", "group": " 巡检 ", "order": 3 },
                { "id": "", "name": "缺标识", "content": "uptime" },
                { "id": "drop", "name": "  ", "content": "uptime" }
            ]
        });
        fs::write(&path, serde_json::to_vec(&data).expect("序列化")).expect("写文件");

        let outcome = SnippetStore::load(dir.path()).expect("加载");
        let rows = outcome.store.list(None);
        assert_eq!(rows.len(), 1, "非法条目应被丢弃");
        assert_eq!(rows[0].group.as_deref(), Some("巡检"), "分组应去空白");
        assert_eq!(rows[0].order, 0, "加载后应归一排序");
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgEntryInvalid));
    }

    #[test]
    fn should_run_read_only_when_version_is_newer() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(SNIPPET_FILE_NAME);
        let newer = serde_json::json!({
            "schema_version": SCHEMA_VERSION + 1,
            "commands": []
        });
        let bytes = serde_json::to_vec(&newer).expect("序列化");
        fs::write(&path, &bytes).expect("写文件");

        let outcome = SnippetStore::load(dir.path()).expect("加载");
        assert!(outcome.store.is_read_only());
        let error = outcome
            .store
            .save(command("A", "a", None), true)
            .expect_err("只读时拒绝写入");
        assert_eq!(error.code, "E-CFG-001");
        assert_eq!(fs::read(&path).expect("读"), bytes, "原文件不得改动");
    }

    #[test]
    fn should_filter_by_group_and_root() {
        let (_dir, store) = store();
        store
            .save(command("根命令", "uptime", None), true)
            .expect("根");
        store
            .save(command("组命令", "ls", Some("运维")), true)
            .expect("组");

        let root: Vec<String> = store
            .list(Some(""))
            .iter()
            .map(|row| row.name.clone())
            .collect();
        assert_eq!(root, vec!["根命令"]);
        let grouped: Vec<String> = store
            .list(Some("运维"))
            .iter()
            .map(|row| row.name.clone())
            .collect();
        assert_eq!(grouped, vec!["组命令"]);
        assert_eq!(store.list(None).len(), 2);
    }
}
