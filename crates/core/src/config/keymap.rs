//! 快捷键绑定仓储（CMP-011）。
//!
//! Ref: TASK-0022 / FR-032、FR-033
//! Ref: DD-0001 4.1.5「配置仓储」、3.1「领域模型」、4.3.4「动作、按键与菜单」、5.1 API-061 至 API-063、7.3 TP-053
//!
//! `keybindings.json` 只存用户绑定；出厂绑定在前端注册表，运行期按动作标识合并。
//! 落盘与连接库共用单写者队列与原子替换：写临时文件、fsync、改名替换。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, RwLock};

use serde_json::Value;

use crate::error::{AppError, ErrorCode};

use super::model::{Keybinding, KeybindingsFile};
use super::store::{backup_file, write_json_atomic, ConfigProblem};

/// 快捷键库文件名。
pub const FILE_NAME: &str = "keybindings.json";
/// 损坏或版本过高时保留的备份文件名。
pub const BACKUP_NAME: &str = "keybindings.json.bak";
/// `keybindings.json` 的当前结构版本。
pub const SCHEMA_VERSION: u32 = 1;
/// 单个动作允许绑定的组合键上限，见 FR-032。
pub const MAX_COMBOS_PER_ACTION: usize = 4;

/// 修饰键的规范顺序；书写、比较与冲突检测都按这一顺序。
const MODIFIER_ORDER: [&str; 4] = ["Ctrl", "Alt", "Shift", "Meta"];

/// 具名主键；与 `DD-0001` 4.3.4 的清单一致。
const NAMED_KEYS: [&str; 15] = [
    "Up",
    "Down",
    "Left",
    "Right",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "Insert",
    "Delete",
    "Tab",
    "Enter",
    "Space",
    "Escape",
    "Backspace",
];

/// 符号主键，一律按物理键位命名。
const SYMBOL_KEYS: [&str; 11] = [
    "Comma",
    "Period",
    "Slash",
    "Backslash",
    "Minus",
    "Equal",
    "Semicolon",
    "Quote",
    "BracketLeft",
    "BracketRight",
    "Backquote",
];

/// 符号字面量到规范主键的别名，与前端 `normalizeCombo` 的写法保持一致。
const SYMBOL_ALIASES: [(&str, &str); 11] = [
    (",", "Comma"),
    (".", "Period"),
    ("/", "Slash"),
    ("\\", "Backslash"),
    ("-", "Minus"),
    ("=", "Equal"),
    (";", "Semicolon"),
    ("'", "Quote"),
    ("[", "BracketLeft"),
    ("]", "BracketRight"),
    ("`", "Backquote"),
];

/// `F1` 至 `F24` 的编号范围。
const FUNCTION_KEY_RANGE: std::ops::RangeInclusive<u8> = 1..=24;
/// 功能键编号最多两位数，`F100` 这类写法不合法。
const FUNCTION_KEY_MAX_DIGITS: usize = 2;

/// `load` 的结果：仓储句柄与启动期问题列表。
pub struct KeymapLoadOutcome {
    /// 仓储句柄
    pub store: KeymapStore,
    /// 启动期问题，按发现顺序记录
    pub problems: Vec<ConfigProblem>,
}

struct Inner {
    data: KeybindingsFile,
    /// 版本高于当前版本时为真：允许读，拒绝任何写入
    read_only: bool,
}

/// 快捷键绑定仓储。
pub struct KeymapStore {
    path: PathBuf,
    inner: RwLock<Inner>,
    writer: Mutex<()>,
}

impl KeymapStore {
    /// 从数据目录加载。文件不存在时写默认值；损坏时备份后回退空表。
    ///
    /// 单条绑定的组合键格式非法或与已保留的绑定冲突时，只丢弃该条并记一条问题，
    /// 不牵连其余绑定；这与「写操作整份拒绝」的语义相反，避免手工改坏一行就全丢。
    pub fn load(dir: impl Into<PathBuf>) -> Result<KeymapLoadOutcome, AppError> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("创建配置目录 {} 失败：{error}", dir.display()))
        })?;
        let path = dir.join(FILE_NAME);
        let mut problems = Vec::new();

        if !path.exists() {
            let data = default_file();
            let store = Self::new(path, data.clone(), false);
            if let Err(error) = store.persist(&data) {
                problems.push(problem(
                    ErrorCode::CfgWriteFailed,
                    format!("写入默认快捷键配置失败：{}", error.message),
                ));
            }
            return Ok(KeymapLoadOutcome { store, problems });
        }

        let raw = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                problems.push(problem(
                    ErrorCode::CfgFileCorrupted,
                    format!("读取 {} 失败：{error}", path.display()),
                ));
                let store = Self::new(path, default_file(), true);
                return Ok(KeymapLoadOutcome { store, problems });
            }
        };

        let value: Value = match serde_json::from_slice(&raw) {
            Ok(value) => value,
            Err(error) => {
                let backup = backup_file(&path, BACKUP_NAME);
                problems.push(problem_with_backup(
                    ErrorCode::CfgFileCorrupted,
                    format!("解析 {} 失败：{error}；已备份并回退默认值", path.display()),
                    backup,
                ));
                let store = Self::new(path, default_file(), false);
                return Ok(KeymapLoadOutcome { store, problems });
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
            return Ok(KeymapLoadOutcome { store, problems });
        }

        match serde_json::from_value::<KeybindingsFile>(value) {
            Ok(data) => {
                let data = sanitize(data, &mut problems);
                Ok(KeymapLoadOutcome {
                    store: Self::new(path, data, false),
                    problems,
                })
            }
            Err(error) => {
                let backup = backup_file(&path, BACKUP_NAME);
                problems.push(problem_with_backup(
                    ErrorCode::CfgFileCorrupted,
                    format!("结构不符合当前模型：{error}；已备份并回退默认值"),
                    backup,
                ));
                Ok(KeymapLoadOutcome {
                    store: Self::new(path, default_file(), false),
                    problems,
                })
            }
        }
    }

    fn new(path: PathBuf, data: KeybindingsFile, read_only: bool) -> Self {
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

    /// 用户绑定列表；按文件顺序返回，`stale` 标记由前端按注册表判定。
    pub fn list(&self) -> Vec<Keybinding> {
        read_lock(&self.inner).data.bindings.clone()
    }

    /// 保存一个动作的绑定；空数组表示显式不绑定。
    ///
    /// 组合键会先归一为规范形式；超过上限、格式非法、同动作重复或与相同作用域的
    /// 其它动作冲突时整条拒绝，不写文件。
    pub fn save(&self, binding: Keybinding) -> Result<(), AppError> {
        self.mutate(|data| {
            let others: Vec<Keybinding> = data
                .bindings
                .iter()
                .filter(|item| item.action_id != binding.action_id)
                .cloned()
                .collect();
            let normalized = validate_binding(&binding, &others)?;
            if let Some(existing) = data
                .bindings
                .iter_mut()
                .find(|item| item.action_id == normalized.action_id)
            {
                *existing = normalized;
            } else {
                data.bindings.push(normalized);
            }
            Ok(())
        })
    }

    /// 删除指定动作的用户绑定；传空数组表示全部重置，恢复出厂绑定。
    pub fn reset(&self, action_ids: &[String]) -> Result<(), AppError> {
        self.mutate(|data| {
            if action_ids.is_empty() {
                data.bindings.clear();
            } else {
                data.bindings
                    .retain(|item| !action_ids.iter().any(|id| id == &item.action_id));
            }
            Ok(())
        })
    }

    /// 所有写操作的唯一入口：串行、先落盘再改内存。
    fn mutate<T>(
        &self,
        apply: impl FnOnce(&mut KeybindingsFile) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let _writer = lock(&self.writer);
        let mut draft = {
            let inner = read_lock(&self.inner);
            if inner.read_only {
                return Err(AppError::new(ErrorCode::CfgMigrationFailed)
                    .with_message("快捷键配置版本高于当前版本，已按只读方式运行")
                    .with_hint("升级应用后再修改快捷键"));
            }
            inner.data.clone()
        };
        let result = apply(&mut draft)?;
        self.persist(&draft)?;
        write_lock(&self.inner).data = draft;
        Ok(result)
    }

    fn persist(&self, data: &KeybindingsFile) -> Result<(), AppError> {
        let value = serde_json::to_value(data).map_err(|error| {
            AppError::new(ErrorCode::CfgWriteFailed)
                .with_detail(format!("序列化快捷键配置失败：{error}"))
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

/// 把任意写法归一为规范形式。
///
/// 修饰键按 `Ctrl`、`Alt`、`Shift`、`Meta` 的顺序书写且不重复，主键按物理键位命名，
/// 字母不区分大小写；裸主键只允许 `F1` 至 `F24`。
pub fn normalize_combo(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut parts: Vec<&str> = trimmed.split('+').collect();
    let primary = canonical_primary(parts.pop()?)?;
    let modifiers = canonical_modifiers(&parts)?;
    if modifiers.is_empty() && !is_function_key(&primary) {
        return None;
    }
    let mut combo = String::new();
    for modifier in modifiers {
        combo.push_str(modifier);
        combo.push('+');
    }
    combo.push_str(&primary);
    Some(combo)
}

/// 校验并归一一条绑定，返回可直接落盘的形式。
///
/// `others` 是除本动作外的其它绑定，用于「相同作用域内跨动作冲突」判定；
/// 传入的 `others` 应已归一，仓储内与加载路径都满足这一点。
pub fn validate_binding(
    binding: &Keybinding,
    others: &[Keybinding],
) -> Result<Keybinding, AppError> {
    let action_id = binding.action_id.trim();
    if action_id.is_empty() {
        return Err(field_error("动作标识不能为空", "keybindings.action_id"));
    }
    if binding.combos.len() > MAX_COMBOS_PER_ACTION {
        return Err(field_error(
            format!("每个动作最多绑定 {MAX_COMBOS_PER_ACTION} 个组合键"),
            "keybindings.combos",
        ));
    }

    let mut combos: Vec<String> = Vec::new();
    for raw in &binding.combos {
        let combo = normalize_combo(raw)
            .ok_or_else(|| field_error(format!("组合键格式非法：{raw}"), "keybindings.combos"))?;
        if combos.contains(&combo) {
            return Err(field_error(
                format!("同一动作内组合键重复：{combo}"),
                "keybindings.combos",
            ));
        }
        combos.push(combo);
    }

    for other in others {
        if other.action_id == action_id || other.scope != binding.scope {
            continue;
        }
        if let Some(conflict) = other.combos.iter().find(|combo| combos.contains(combo)) {
            return Err(field_error(
                format!("组合键 {conflict} 已被 {} 占用", other.action_id),
                "keybindings.combos",
            ));
        }
    }

    Ok(Keybinding {
        action_id: action_id.to_owned(),
        combos,
        scope: binding.scope,
    })
}

/// 主键是否在清单内，返回规范写法。
fn canonical_primary(token: &str) -> Option<String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some((_, canonical)) = SYMBOL_ALIASES.iter().find(|(alias, _)| *alias == trimmed) {
        return Some((*canonical).to_owned());
    }
    let upper = trimmed.to_uppercase();
    if upper.chars().count() == 1 {
        let character = upper.chars().next()?;
        if character.is_ascii_uppercase() || character.is_ascii_digit() {
            return Some(upper);
        }
        return None;
    }
    if is_function_key(&upper) {
        return Some(upper);
    }
    let named = NAMED_KEYS
        .iter()
        .chain(SYMBOL_KEYS.iter())
        .find(|name| name.eq_ignore_ascii_case(trimmed))?;
    Some((*named).to_owned())
}

/// 解析修饰键片段：去重后按规范顺序重排，未知修饰键返回 `None`。
fn canonical_modifiers(parts: &[&str]) -> Option<Vec<&'static str>> {
    let mut indices: Vec<usize> = Vec::new();
    for part in parts {
        let token = part.trim();
        let index = MODIFIER_ORDER
            .iter()
            .position(|name| name.eq_ignore_ascii_case(token))?;
        if !indices.contains(&index) {
            indices.push(index);
        }
    }
    indices.sort_unstable();
    Some(
        indices
            .into_iter()
            .map(|index| MODIFIER_ORDER[index])
            .collect(),
    )
}

/// 主键是否为 `F1` 至 `F24`。
fn is_function_key(key: &str) -> bool {
    let Some(number) = key.strip_prefix('F') else {
        return false;
    };
    if number.is_empty() || number.len() > FUNCTION_KEY_MAX_DIGITS || number.starts_with('0') {
        return false;
    }
    let Ok(index) = number.parse::<u8>() else {
        return false;
    };
    FUNCTION_KEY_RANGE.contains(&index)
}

/// 加载时逐条归一：非法或与已保留条目冲突的绑定被丢弃并记问题。
///
/// 同一动作出现多条时后者覆盖前者（4.1.5 要求按动作各一条），覆盖本身记一条问题。
fn sanitize(mut data: KeybindingsFile, problems: &mut Vec<ConfigProblem>) -> KeybindingsFile {
    let mut kept: Vec<Keybinding> = Vec::new();
    for binding in data.bindings.drain(..) {
        match validate_binding(&binding, &kept) {
            Ok(binding) => {
                let action_id = binding.action_id.clone();
                if let Some(index) = kept.iter().position(|item| item.action_id == action_id) {
                    problems.push(problem(
                        ErrorCode::CfgEntryInvalid,
                        format!("动作 {action_id} 存在重复绑定，已保留后一条"),
                    ));
                    kept.remove(index);
                }
                kept.push(binding);
            }
            Err(error) => problems.push(problem(
                ErrorCode::CfgEntryInvalid,
                format!("丢弃无效的快捷键绑定：{}", error.message),
            )),
        }
    }
    KeybindingsFile {
        schema_version: SCHEMA_VERSION,
        bindings: kept,
    }
}

fn default_file() -> KeybindingsFile {
    KeybindingsFile {
        schema_version: SCHEMA_VERSION,
        bindings: Vec::new(),
    }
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
    use crate::config::model::BindingScope;

    fn binding(action_id: &str, combos: &[&str], scope: BindingScope) -> Keybinding {
        Keybinding {
            action_id: action_id.to_owned(),
            combos: combos.iter().map(|combo| (*combo).to_owned()).collect(),
            scope,
        }
    }

    fn store() -> (tempfile::TempDir, KeymapStore) {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let outcome = KeymapStore::load(dir.path()).expect("加载必须成功");
        (dir, outcome.store)
    }

    #[test]
    fn should_normalize_combo_when_modifiers_out_of_order() {
        assert_eq!(
            normalize_combo("Shift+Ctrl+w").as_deref(),
            Some("Ctrl+Shift+W")
        );
        assert_eq!(normalize_combo("\\").as_deref(), None);
        assert_eq!(normalize_combo("F1").as_deref(), Some("F1"));
        assert_eq!(normalize_combo("W").as_deref(), None);
        assert_eq!(
            normalize_combo("Ctrl+Shift+\\").as_deref(),
            Some("Ctrl+Shift+Backslash")
        );
        assert_eq!(normalize_combo("Ctrl+Unknown").as_deref(), None);
        assert_eq!(
            normalize_combo("Shift+Ctrl+W").as_deref(),
            Some("Ctrl+Shift+W")
        );
    }

    #[test]
    fn should_create_default_file_when_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let outcome = KeymapStore::load(dir.path()).expect("加载");
        assert!(outcome.problems.is_empty());
        let path = dir.path().join(FILE_NAME);
        assert!(path.exists(), "应写出默认文件");
        let value: Value =
            serde_json::from_slice(&fs::read(&path).expect("应可读取")).expect("应为合法 JSON");
        assert_eq!(value["schema_version"], SCHEMA_VERSION);
    }

    #[test]
    fn should_persist_binding_and_reload() {
        let (dir, store) = store();
        store
            .save(binding(
                "session.close-tab",
                &["Ctrl+Shift+W"],
                BindingScope::Window,
            ))
            .expect("保存应成功");
        assert_eq!(store.list().len(), 1);

        drop(store);
        let outcome = KeymapStore::load(dir.path()).expect("重新加载");
        let rows = outcome.store.list();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].action_id, "session.close-tab");
        assert_eq!(rows[0].combos, vec!["Ctrl+Shift+W".to_owned()]);
    }

    #[test]
    fn should_reject_fifth_combo_and_keep_file() {
        let (dir, store) = store();
        let error = store
            .save(binding(
                "session.new-tab",
                &[
                    "Ctrl+Shift+T",
                    "Ctrl+Shift+Y",
                    "Ctrl+Shift+U",
                    "Ctrl+Shift+I",
                    "Ctrl+Shift+O",
                ],
                BindingScope::Global,
            ))
            .expect_err("第 5 个组合应被拒绝");
        assert_eq!(error.code, "E-CFG-004");
        assert_eq!(error.hint_ref.as_deref(), Some("keybindings.combos"));
        assert!(store.list().is_empty(), "拒绝时不得写入");
        assert!(!dir.path().join("keybindings.json.tmp").exists());
    }

    #[test]
    fn should_reject_duplicate_combo_within_action() {
        let (_dir, store) = store();
        let error = store
            .save(binding(
                "session.new-tab",
                &["Ctrl+Shift+T", "Ctrl+Shift+t"],
                BindingScope::Global,
            ))
            .expect_err("同动作重复应被拒绝");
        assert_eq!(error.code, "E-CFG-004");
    }

    #[test]
    fn should_reject_cross_action_conflict_in_same_scope() {
        let (_dir, store) = store();
        store
            .save(binding(
                "session.close-tab",
                &["Ctrl+W"],
                BindingScope::Window,
            ))
            .expect("首次保存");
        let error = store
            .save(binding("split.close", &["Ctrl+W"], BindingScope::Window))
            .expect_err("同作用域冲突应被拒绝");
        assert!(error.message.contains("session.close-tab"), "应指出占用者");
    }

    #[test]
    fn should_allow_same_combo_in_different_scope() {
        let (_dir, store) = store();
        store
            .save(binding("sftp.refresh", &["F5"], BindingScope::Panel))
            .expect("面板作用域");
        store
            .save(binding("split.next-focus", &["F5"], BindingScope::Window))
            .expect("不同作用域可共存");
        assert_eq!(store.list().len(), 2);
    }

    #[test]
    fn should_keep_empty_combo_list_as_explicit_unbind() {
        let (dir, store) = store();
        store
            .save(binding(
                "session.close-tab",
                &["Ctrl+Shift+W"],
                BindingScope::Window,
            ))
            .expect("保存");
        store
            .save(binding("session.close-tab", &[], BindingScope::Window))
            .expect("清空绑定");

        drop(store);
        let rows = KeymapStore::load(dir.path())
            .expect("重新加载")
            .store
            .list();
        assert_eq!(rows.len(), 1, "空数组应保留为显式不绑定");
        assert!(rows[0].combos.is_empty());
    }

    #[test]
    fn should_reset_one_action_and_all_actions() {
        let (_dir, store) = store();
        store
            .save(binding(
                "session.new-tab",
                &["Ctrl+Shift+T"],
                BindingScope::Global,
            ))
            .expect("保存");
        store
            .save(binding(
                "term.find",
                &["Ctrl+Shift+F"],
                BindingScope::Terminal,
            ))
            .expect("保存");

        store
            .reset(&["session.new-tab".to_owned()])
            .expect("重置单条");
        let rows = store.list();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].action_id, "term.find");

        store.reset(&[]).expect("全部重置");
        assert!(store.list().is_empty(), "全部重置应清空用户绑定");
    }

    #[test]
    fn should_run_read_only_when_version_is_newer() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let newer = serde_json::json!({
            "schema_version": SCHEMA_VERSION + 1,
            "bindings": []
        });
        let bytes = serde_json::to_vec(&newer).expect("序列化");
        fs::write(&path, &bytes).expect("写文件");

        let outcome = KeymapStore::load(dir.path()).expect("加载");
        assert!(outcome.store.is_read_only());
        let error = outcome
            .store
            .save(binding(
                "session.new-tab",
                &["Ctrl+Shift+T"],
                BindingScope::Global,
            ))
            .expect_err("只读时拒绝写入");
        assert_eq!(error.code, "E-CFG-001");
        assert_eq!(fs::read(&path).expect("读"), bytes, "原文件不得改动");
    }

    #[test]
    fn should_keep_bindings_when_version_and_scope_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let data = serde_json::json!({
            "bindings": [
                { "action_id": "session.new-tab", "combos": ["Ctrl+Shift+T"] },
                { "action_id": "sftp.refresh", "combos": ["F5"], "scope": "panel" }
            ]
        });
        fs::write(&path, serde_json::to_vec(&data).expect("序列化")).expect("写文件");

        let outcome = KeymapStore::load(dir.path()).expect("加载");
        let rows = outcome.store.list();
        assert_eq!(rows.len(), 2, "缺版本与缺作用域不得让整份回退");
        assert_eq!(rows[0].scope, BindingScope::Global, "缺省作用域按 global");
        assert_eq!(rows[1].scope, BindingScope::Panel);
        assert!(!outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgFileCorrupted));

        outcome
            .store
            .save(binding("sftp.refresh", &["F6"], BindingScope::Panel))
            .expect("归一后应可写回");
        let value: Value =
            serde_json::from_slice(&fs::read(&path).expect("读")).expect("合法 JSON");
        assert_eq!(value["schema_version"], SCHEMA_VERSION, "写回时补齐版本");
    }

    #[test]
    fn should_keep_last_binding_when_action_repeats() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let data = serde_json::json!({
            "schema_version": SCHEMA_VERSION,
            "bindings": [
                { "action_id": "session.new-tab", "combos": ["Ctrl+Shift+T"], "scope": "global" },
                { "action_id": "session.new-tab", "combos": ["Ctrl+Alt+T"], "scope": "global" }
            ]
        });
        fs::write(&path, serde_json::to_vec(&data).expect("序列化")).expect("写文件");

        let outcome = KeymapStore::load(dir.path()).expect("加载");
        let rows = outcome.store.list();
        assert_eq!(rows.len(), 1, "同一动作只保留一条");
        assert_eq!(rows[0].combos, vec!["Ctrl+Alt+T".to_owned()]);
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgEntryInvalid));
    }

    #[test]
    fn should_normalize_every_documented_primary_key() {
        for name in NAMED_KEYS.iter() {
            let input = format!("Ctrl+{name}");
            assert_eq!(
                normalize_combo(&input).as_deref(),
                Some(input.as_str()),
                "具名主键 {name}"
            );
        }
        for name in SYMBOL_KEYS.iter() {
            let input = format!("Ctrl+{name}");
            assert_eq!(
                normalize_combo(&input).as_deref(),
                Some(input.as_str()),
                "符号主键 {name}"
            );
        }
        for (alias, canonical) in SYMBOL_ALIASES.iter() {
            let input = format!("Ctrl+{alias}");
            let expected = format!("Ctrl+{canonical}");
            assert_eq!(
                normalize_combo(&input).as_deref(),
                Some(expected.as_str()),
                "符号别名 {alias}"
            );
        }
        for index in FUNCTION_KEY_RANGE {
            let input = format!("F{index}");
            assert_eq!(
                normalize_combo(&input).as_deref(),
                Some(input.as_str()),
                "功能键 {input}"
            );
        }
    }

    #[test]
    fn should_backup_corrupt_file_and_fall_back() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        fs::write(&path, b"{ not json").expect("写文件");

        let outcome = KeymapStore::load(dir.path()).expect("加载");
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgFileCorrupted));
        assert!(dir.path().join(BACKUP_NAME).exists());
        assert!(outcome.store.list().is_empty());
    }

    #[test]
    fn should_drop_invalid_entry_and_keep_valid_ones_on_load() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let data = serde_json::json!({
            "schema_version": SCHEMA_VERSION,
            "bindings": [
                { "action_id": "session.new-tab", "combos": ["Ctrl+Shift+T"], "scope": "global" },
                { "action_id": "session.broken", "combos": ["W"], "scope": "global" }
            ]
        });
        fs::write(&path, serde_json::to_vec(&data).expect("序列化")).expect("写文件");

        let outcome = KeymapStore::load(dir.path()).expect("加载");
        let rows = outcome.store.list();
        assert_eq!(rows.len(), 1, "非法条目应被丢弃");
        assert_eq!(rows[0].action_id, "session.new-tab");
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgEntryInvalid));
    }
}
