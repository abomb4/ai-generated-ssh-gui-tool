//! 配置仓储：单写者原子写、版本迁移与连接/分组增删改查（CMP-011）。
//!
//! Ref: DD-0001 4.1.5「配置仓储」、3.4「配置写入」、TP-002/TP-003/TP-050
//!
//! 每个数据文件只有一个写入方：本模块内的写操作全部经过 `mutate`，
//! 由一把写锁串行化，再以「临时文件 → fsync → 改名」落盘。写失败时内存与磁盘都保持旧值。

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, RwLock};

use serde_json::Value;

use crate::error::{AppError, ErrorCode};
use crate::util::{now_ms, uuid_v4};

use super::group;
use super::migrate;
use super::model::{
    ConfigSnapshot, Connection, ConnectionView, ConnectionsFile, Group, CURRENT_SCHEMA_VERSION,
};
use super::validate;

/// 连接库文件名。
pub const FILE_NAME: &str = "connections.json";
/// 迁移或损坏时保留的备份文件名。
pub const BACKUP_NAME: &str = "connections.json.bak";

/// 启动时发现的配置问题。只记日志与通知，不阻断启动。
#[derive(Debug, Clone)]
pub struct ConfigProblem {
    /// 对应错误码
    pub code: ErrorCode,
    /// 面向日志的说明
    pub message: String,
    /// 备份文件位置
    pub backup: Option<PathBuf>,
}

/// `load` 的结果：仓储句柄与启动期问题列表。
pub struct LoadOutcome {
    /// 仓储句柄
    pub store: ConfigStore,
    /// 启动期问题，按发现顺序
    pub problems: Vec<ConfigProblem>,
}

struct Inner {
    data: ConnectionsFile,
    /// 版本高于当前版本时为真：允许读，拒绝任何写入，避免覆盖新版文件
    read_only: bool,
}

/// 连接库仓储。
pub struct ConfigStore {
    dir: PathBuf,
    path: PathBuf,
    inner: RwLock<Inner>,
    writer: Mutex<()>,
}

impl ConfigStore {
    /// 从数据目录加载。文件不存在时写默认值；损坏时备份后回退默认值。
    pub fn load(dir: impl Into<PathBuf>) -> Result<LoadOutcome, AppError> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("创建配置目录 {} 失败：{error}", dir.display()))
        })?;
        let path = dir.join(FILE_NAME);
        let mut problems = Vec::new();

        if !path.exists() {
            let data = default_file();
            let store = Self::new(dir, path, data.clone(), false);
            if let Err(error) = store.persist(&data) {
                problems.push(ConfigProblem {
                    code: ErrorCode::CfgWriteFailed,
                    message: format!("写入默认配置失败：{}", error.message),
                    backup: None,
                });
            }
            return Ok(LoadOutcome { store, problems });
        }

        let raw = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                problems.push(ConfigProblem {
                    code: ErrorCode::CfgFileCorrupted,
                    message: format!("读取 {} 失败：{error}", path.display()),
                    backup: None,
                });
                let store = Self::new(dir, path, default_file(), true);
                return Ok(LoadOutcome { store, problems });
            }
        };

        let value: Value = match serde_json::from_slice(&raw) {
            Ok(value) => value,
            Err(error) => {
                let backup = backup_file(&path, BACKUP_NAME);
                problems.push(ConfigProblem {
                    code: ErrorCode::CfgFileCorrupted,
                    message: format!("解析 {} 失败：{error}；已备份并回退默认值", path.display()),
                    backup,
                });
                let store = Self::new(dir, path, default_file(), false);
                return Ok(LoadOutcome { store, problems });
            }
        };

        let version = value
            .get("schema_version")
            .and_then(Value::as_u64)
            .map(|value| u32::try_from(value).unwrap_or(u32::MAX))
            .unwrap_or(0);

        if version > CURRENT_SCHEMA_VERSION {
            problems.push(ConfigProblem {
                code: ErrorCode::CfgMigrationFailed,
                message: format!(
                    "{} 的结构版本 {version} 高于当前支持的 {CURRENT_SCHEMA_VERSION}，按只读方式启动",
                    path.display()
                ),
                backup: None,
            });
            let store = Self::new(dir, path, default_file(), true);
            return Ok(LoadOutcome { store, problems });
        }

        let value = if version < CURRENT_SCHEMA_VERSION {
            let backup = backup_file(&path, BACKUP_NAME);
            match migrate::migrate(value, version) {
                Ok(migrated) => {
                    if let Err(error) = write_json_atomic(&path, &migrated) {
                        problems.push(ConfigProblem {
                            code: ErrorCode::CfgMigrationFailed,
                            message: format!("迁移后写回失败：{}", error.message),
                            backup,
                        });
                        let store = Self::new(dir, path, default_file(), true);
                        return Ok(LoadOutcome { store, problems });
                    }
                    tracing::info!(
                        from = version,
                        to = CURRENT_SCHEMA_VERSION,
                        backup = ?backup,
                        "连接库已迁移"
                    );
                    migrated
                }
                Err(error) => {
                    problems.push(ConfigProblem {
                        code: ErrorCode::CfgMigrationFailed,
                        message: format!("迁移失败：{}", error.message),
                        backup,
                    });
                    let store = Self::new(dir, path, default_file(), true);
                    return Ok(LoadOutcome { store, problems });
                }
            }
        } else {
            value
        };

        match serde_json::from_value::<ConnectionsFile>(value) {
            Ok(data) => Ok(LoadOutcome {
                store: Self::new(dir, path, data, false),
                problems,
            }),
            Err(error) => {
                let backup = backup_file(&path, BACKUP_NAME);
                problems.push(ConfigProblem {
                    code: ErrorCode::CfgFileCorrupted,
                    message: format!("结构不符合当前模型：{error}；已备份并回退默认值"),
                    backup,
                });
                Ok(LoadOutcome {
                    store: Self::new(dir, path, default_file(), false),
                    problems,
                })
            }
        }
    }

    fn new(dir: PathBuf, path: PathBuf, data: ConnectionsFile, read_only: bool) -> Self {
        Self {
            dir,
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

    /// 配置快照（`cfg_read`）。
    pub fn snapshot(&self) -> ConfigSnapshot {
        ConfigSnapshot::from(&read_lock(&self.inner).data)
    }

    /// 连接清单，可按分组与查询串过滤。查询在内存索引上完成。
    pub fn list(&self, group_id: Option<&str>, query: &str) -> Vec<ConnectionView> {
        let inner = read_lock(&self.inner);
        let needle = query.trim().to_lowercase();
        let mut rows: Vec<ConnectionView> = inner
            .data
            .connections
            .iter()
            .filter(|conn| group_id.is_none() || conn.group_id.as_deref() == group_id)
            .filter(|conn| needle.is_empty() || matches(conn, &needle))
            .map(ConnectionView::from_connection)
            .collect();
        rows.sort_by(|left, right| {
            left.order
                .cmp(&right.order)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
                .then_with(|| left.id.cmp(&right.id))
        });
        rows
    }

    /// 最近使用的连接（`conn_recent`）。
    pub fn recent(&self, limit: usize) -> Vec<ConnectionView> {
        let inner = read_lock(&self.inner);
        let mut rows: Vec<&Connection> = inner
            .data
            .connections
            .iter()
            .filter(|conn| conn.last_used_at.is_some())
            .collect();
        rows.sort_by_key(|conn| std::cmp::Reverse(conn.last_used_at));
        rows.into_iter()
            .take(limit)
            .map(ConnectionView::from_connection)
            .collect()
    }

    /// 取单条连接（`conn_get`）。
    pub fn get(&self, id: &str) -> Result<Connection, AppError> {
        read_lock(&self.inner)
            .data
            .connections
            .iter()
            .find(|conn| conn.id == id)
            .cloned()
            .ok_or_else(|| missing_connection(id))
    }

    /// 新建或保存连接。返回连接标识。
    pub fn save(&self, input: &Connection, is_new: bool) -> Result<String, AppError> {
        let mut conn = input.clone();
        validate::normalize(&mut conn);
        self.mutate(|data| {
            if is_new {
                if conn.id.trim().is_empty() {
                    conn.id = uuid_v4();
                }
                if data.connections.iter().any(|other| other.id == conn.id) {
                    return Err(field_error("conn.id", "连接标识已存在，不能作为新连接保存"));
                }
                let now = now_ms();
                conn.created_at = now;
                conn.updated_at = now;
                conn.last_used_at = None;
                validate::connection(data, &conn)?;
                conn.order = next_connection_order(data, conn.group_id.as_deref());
                data.connections.push(conn.clone());
                Ok(conn.id)
            } else {
                if conn.id.trim().is_empty() {
                    return Err(field_error("conn.id", "缺少连接标识"));
                }
                let existing = data
                    .connections
                    .iter()
                    .find(|other| other.id == conn.id)
                    .cloned()
                    .ok_or_else(|| missing_connection(&conn.id))?;
                conn.created_at = existing.created_at;
                conn.last_used_at = existing.last_used_at;
                conn.updated_at = now_ms();
                validate::connection(data, &conn)?;
                if existing.group_id == conn.group_id {
                    conn.order = existing.order;
                } else {
                    conn.order = next_connection_order(data, conn.group_id.as_deref());
                }
                let target = data
                    .connections
                    .iter_mut()
                    .find(|other| other.id == conn.id)
                    .ok_or_else(|| missing_connection(&conn.id))?;
                *target = conn.clone();
                renumber_connections(data, conn.group_id.as_deref());
                if existing.group_id != conn.group_id {
                    renumber_connections(data, existing.group_id.as_deref());
                }
                Ok(conn.id)
            }
        })
    }

    /// 删除连接，返回被删除的条目（供调用方清理凭据）。
    pub fn delete(&self, id: &str) -> Result<Connection, AppError> {
        self.mutate(|data| {
            let index = data
                .connections
                .iter()
                .position(|conn| conn.id == id)
                .ok_or_else(|| missing_connection(id))?;
            let removed = data.connections.remove(index);
            renumber_connections(data, removed.group_id.as_deref());
            Ok(removed)
        })
    }

    /// 复制连接，名称追加「副本」，凭据引用不复制。
    pub fn duplicate(&self, id: &str) -> Result<String, AppError> {
        self.mutate(|data| {
            let source = data
                .connections
                .iter()
                .find(|conn| conn.id == id)
                .cloned()
                .ok_or_else(|| missing_connection(id))?;
            let mut copy = source.clone();
            copy.id = uuid_v4();
            copy.name = copy_name(data, &source);
            let now = now_ms();
            copy.created_at = now;
            copy.updated_at = now;
            copy.last_used_at = None;
            copy.auth.password_ref = None;
            copy.auth.passphrase_ref = None;
            for rule in &mut copy.tunnels {
                rule.id = uuid_v4();
            }
            copy.order = next_connection_order(data, copy.group_id.as_deref());
            data.connections.push(copy.clone());
            Ok(copy.id)
        })
    }

    /// 移动连接到目标分组并插入指定位置；`index` 超出范围时追加到末尾。
    pub fn move_connection(
        &self,
        id: &str,
        group_id: Option<&str>,
        index: usize,
    ) -> Result<(), AppError> {
        self.mutate(|data| {
            if let Some(target) = group_id {
                if !data.groups.iter().any(|group| group.id == target) {
                    return Err(field_error("conn.group_id", "目标分组不存在"));
                }
            }
            let existing = data
                .connections
                .iter()
                .find(|conn| conn.id == id)
                .cloned()
                .ok_or_else(|| missing_connection(id))?;
            let target = data
                .connections
                .iter_mut()
                .find(|conn| conn.id == id)
                .ok_or_else(|| missing_connection(id))?;
            target.group_id = group_id.map(str::to_owned);
            place_connection(data, id, index);
            if existing.group_id.as_deref() != group_id {
                renumber_connections(data, existing.group_id.as_deref());
            }
            Ok(())
        })
    }

    /// 新建分组，返回分组标识。
    pub fn create_group(
        &self,
        parent_id: Option<&str>,
        name: &str,
        index: Option<usize>,
    ) -> Result<String, AppError> {
        self.mutate(|data| {
            if let Some(parent) = parent_id {
                if !data.groups.iter().any(|group| group.id == parent) {
                    return Err(field_error("group.parent_id", "父分组不存在"));
                }
            }
            let group = Group {
                id: uuid_v4(),
                name: name.trim().to_owned(),
                parent_id: parent_id.map(str::to_owned),
                order: 0,
                collapsed: false,
            };
            validate::group(data, &group)?;
            data.groups.push(group.clone());
            place_group(data, &group.id, index);
            Ok(group.id)
        })
    }

    /// 重命名分组。
    pub fn rename_group(&self, id: &str, name: &str) -> Result<(), AppError> {
        self.mutate(|data| {
            let mut target = data
                .groups
                .iter()
                .find(|group| group.id == id)
                .cloned()
                .ok_or_else(|| missing_group(id))?;
            target.name = name.trim().to_owned();
            validate::group(data, &target)?;
            let stored = data
                .groups
                .iter_mut()
                .find(|group| group.id == id)
                .ok_or_else(|| missing_group(id))?;
            stored.name = target.name;
            Ok(())
        })
    }

    /// 删除分组：子分组与连接上移到父级，不级联删除。
    pub fn delete_group(&self, id: &str) -> Result<(), AppError> {
        self.mutate(|data| {
            let target = data
                .groups
                .iter()
                .find(|group| group.id == id)
                .cloned()
                .ok_or_else(|| missing_group(id))?;
            let parent = target.parent_id.clone();
            let child_ids: Vec<String> = data
                .groups
                .iter()
                .filter(|group| group.parent_id.as_deref() == Some(id))
                .map(|group| group.id.clone())
                .collect();
            let conn_ids: Vec<String> = data
                .connections
                .iter()
                .filter(|conn| conn.group_id.as_deref() == Some(id))
                .map(|conn| conn.id.clone())
                .collect();

            data.groups.retain(|group| group.id != id);

            for child in child_ids {
                if let Some(group) = data.groups.iter_mut().find(|group| group.id == child) {
                    group.parent_id = parent.clone();
                }
                place_group(data, &child, None);
            }
            for conn in conn_ids {
                if let Some(entry) = data.connections.iter_mut().find(|entry| entry.id == conn) {
                    entry.group_id = parent.clone();
                }
                place_connection(data, &conn, usize::MAX);
            }
            group::renumber(&mut data.groups, parent.as_deref());
            renumber_connections(data, parent.as_deref());
            Ok(())
        })
    }

    /// 移动分组到新父级并插入指定位置。
    pub fn move_group(
        &self,
        id: &str,
        parent_id: Option<&str>,
        index: usize,
    ) -> Result<(), AppError> {
        self.mutate(|data| {
            if let Some(parent) = parent_id {
                if !data.groups.iter().any(|group| group.id == parent) {
                    return Err(field_error("group.parent_id", "父分组不存在"));
                }
            }
            let mut moving = data
                .groups
                .iter()
                .find(|group| group.id == id)
                .cloned()
                .ok_or_else(|| missing_group(id))?;
            if parent_id == Some(id) {
                return Err(field_error("group.parent_id", "不能把分组移动到自身下"));
            }
            let previous_parent = moving.parent_id.clone();
            moving.parent_id = parent_id.map(str::to_owned);
            validate::group(data, &moving)?;
            let stored = data
                .groups
                .iter_mut()
                .find(|group| group.id == id)
                .ok_or_else(|| missing_group(id))?;
            stored.parent_id = moving.parent_id.clone();
            place_group(data, id, Some(index));
            group::renumber(&mut data.groups, previous_parent.as_deref());
            Ok(())
        })
    }

    /// 记录一次使用，更新 `last_used_at`。
    pub fn touch(&self, id: &str) -> Result<(), AppError> {
        self.mutate(|data| {
            let target = data
                .connections
                .iter_mut()
                .find(|conn| conn.id == id)
                .ok_or_else(|| missing_connection(id))?;
            target.last_used_at = Some(now_ms());
            Ok(())
        })
    }

    /// 所有写操作的唯一入口：串行、先落盘再改内存。
    fn mutate<T>(
        &self,
        apply: impl FnOnce(&mut ConnectionsFile) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let _writer = lock(&self.writer);
        let mut draft = {
            let inner = read_lock(&self.inner);
            if inner.read_only {
                return Err(AppError::new(ErrorCode::CfgMigrationFailed)
                    .with_message("配置文件版本高于当前版本，已按只读方式运行")
                    .with_hint("升级应用后再修改连接"));
            }
            inner.data.clone()
        };
        let result = apply(&mut draft)?;
        self.persist(&draft)?;
        write_lock(&self.inner).data = draft;
        Ok(result)
    }

    fn persist(&self, data: &ConnectionsFile) -> Result<(), AppError> {
        let value = serde_json::to_value(data).map_err(|error| {
            AppError::new(ErrorCode::CfgWriteFailed)
                .with_detail(format!("序列化连接库失败：{error}"))
        })?;
        write_json_atomic(&self.path, &value).map_err(|error| {
            AppError::new(ErrorCode::CfgWriteFailed).with_detail(format!(
                "写入 {} 失败：{}",
                self.path.display(),
                error.detail.as_deref().unwrap_or(error.message.as_str())
            ))
        })?;
        let _ = &self.dir;
        Ok(())
    }
}

/// 原子写 JSON：临时文件 → fsync → 改名替换；失败时清理临时文件。
///
/// 连接库与快捷键库共用这一实现，保证两个数据文件的落盘语义一致。
pub(crate) fn write_json_atomic(path: &Path, value: &Value) -> Result<(), AppError> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| {
        AppError::new(ErrorCode::CfgWriteFailed).with_detail(format!("序列化失败：{error}"))
    })?;
    let temp = path.with_extension("json.tmp");
    let result = (|| -> std::io::Result<()> {
        let mut file = File::create(&temp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)?;
        #[cfg(unix)]
        {
            if let Some(dir) = path.parent() {
                File::open(dir)?.sync_all()?;
            }
        }
        Ok(())
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temp);
        return Err(AppError::new(ErrorCode::CfgWriteFailed)
            .with_detail(format!("写入 {} 失败：{error}", path.display())));
    }
    Ok(())
}

/// 把损坏或待迁移的文件复制一份备份，返回备份路径。
///
/// 备份名由调用方给出：连接库与快捷键库各有自己的 `.bak` 文件名。
pub(crate) fn backup_file(path: &Path, backup_name: &str) -> Option<PathBuf> {
    let backup = path.with_file_name(backup_name);
    fs::copy(path, &backup).ok().map(|_| backup)
}

fn default_file() -> ConnectionsFile {
    ConnectionsFile {
        schema_version: CURRENT_SCHEMA_VERSION,
        groups: Vec::new(),
        connections: Vec::new(),
    }
}

fn matches(conn: &Connection, needle: &str) -> bool {
    let haystacks = [
        conn.name.as_str(),
        conn.host.as_str(),
        conn.user.as_str(),
        conn.note.as_deref().unwrap_or_default(),
    ];
    haystacks
        .iter()
        .any(|value| value.to_lowercase().contains(needle))
}

fn next_connection_order(data: &ConnectionsFile, group_id: Option<&str>) -> i64 {
    data.connections
        .iter()
        .filter(|conn| conn.group_id.as_deref() == group_id)
        .map(|conn| conn.order)
        .max()
        .map_or(0, |order| order + 1)
}

fn renumber_connections(data: &mut ConnectionsFile, group_id: Option<&str>) {
    let mut ordered: Vec<(i64, String, String)> = data
        .connections
        .iter()
        .filter(|conn| conn.group_id.as_deref() == group_id)
        .map(|conn| (conn.order, conn.name.to_lowercase(), conn.id.clone()))
        .collect();
    ordered.sort();
    for (index, (_, _, id)) in ordered.into_iter().enumerate() {
        if let Some(conn) = data.connections.iter_mut().find(|conn| conn.id == id) {
            conn.order = index as i64;
        }
    }
}

/// 在所属分组内把连接放到 `index` 位置；越界追加到末尾。
fn place_connection(data: &mut ConnectionsFile, id: &str, index: usize) {
    let Some(current) = data.connections.iter().find(|conn| conn.id == id).cloned() else {
        return;
    };
    let mut ordered: Vec<(i64, String, String)> = data
        .connections
        .iter()
        .filter(|conn| conn.group_id == current.group_id && conn.id != id)
        .map(|conn| (conn.order, conn.name.to_lowercase(), conn.id.clone()))
        .collect();
    ordered.sort();
    let mut siblings: Vec<String> = ordered.into_iter().map(|(_, _, id)| id).collect();
    let position = index.min(siblings.len());
    siblings.insert(position, id.to_owned());
    for (position, id) in siblings.iter().enumerate() {
        if let Some(conn) = data.connections.iter_mut().find(|conn| &conn.id == id) {
            conn.order = position as i64;
        }
    }
}

/// 在所属分组内把分组放到 `index` 位置；越界追加到末尾。
fn place_group(data: &mut ConnectionsFile, id: &str, index: Option<usize>) {
    let Some(current) = data.groups.iter().find(|group| group.id == id).cloned() else {
        return;
    };
    let mut ordered: Vec<(i64, String, String)> = data
        .groups
        .iter()
        .filter(|group| group.parent_id == current.parent_id && group.id != id)
        .map(|group| (group.order, group.name.to_lowercase(), group.id.clone()))
        .collect();
    ordered.sort();
    let mut siblings: Vec<String> = ordered.into_iter().map(|(_, _, id)| id).collect();
    let position = index.unwrap_or(siblings.len()).min(siblings.len());
    siblings.insert(position, id.to_owned());
    for (position, id) in siblings.iter().enumerate() {
        if let Some(group) = data.groups.iter_mut().find(|group| &group.id == id) {
            group.order = position as i64;
        }
    }
}

fn copy_name(data: &ConnectionsFile, source: &Connection) -> String {
    let base = format!("{} 副本", source.name.trim());
    let taken = |candidate: &str| {
        data.connections.iter().any(|conn| {
            conn.group_id == source.group_id
                && conn.name.trim().to_lowercase() == candidate.to_lowercase()
        })
    };
    if !taken(&base) {
        return base;
    }
    for index in 2..1000 {
        let candidate = format!("{base} {index}");
        if !taken(&candidate) {
            return candidate;
        }
    }
    format!("{base} {}", now_ms())
}

fn field_error(field: &str, message: &str) -> AppError {
    AppError::new(ErrorCode::CfgEntryInvalid)
        .with_message(message)
        .with_hint_ref(field)
}

fn missing_connection(id: &str) -> AppError {
    AppError::new(ErrorCode::CfgEntryInvalid)
        .with_message(format!("连接 {id} 不存在"))
        .with_hint_ref("conn.id")
}

fn missing_group(id: &str) -> AppError {
    AppError::new(ErrorCode::CfgGroupInvalid)
        .with_message(format!("分组 {id} 不存在"))
        .with_hint_ref("group.id")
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
    use std::sync::Arc;
    use std::time::Instant;

    use super::*;
    use crate::config::model::{AuthConfig, ConnectionOverrides};

    fn sample(name: &str) -> Connection {
        Connection {
            id: String::new(),
            name: name.to_owned(),
            host: "example.com".to_owned(),
            port: 22,
            user: "root".to_owned(),
            auth: AuthConfig::default(),
            group_id: None,
            color: None,
            note: None,
            tunnels: Vec::new(),
            overrides: ConnectionOverrides::default(),
            order: 0,
            created_at: 0,
            updated_at: 0,
            last_used_at: None,
        }
    }

    fn store() -> (tempfile::TempDir, ConfigStore) {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let outcome = ConfigStore::load(dir.path()).expect("加载必须成功");
        (dir, outcome.store)
    }

    #[test]
    fn should_create_default_file_when_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let outcome = ConfigStore::load(dir.path()).expect("加载必须成功");
        assert!(outcome.problems.is_empty());
        let path = dir.path().join(FILE_NAME);
        assert!(path.exists(), "应写出默认文件");
        let value: Value = serde_json::from_slice(&std::fs::read(&path).expect("应可读取"))
            .expect("应为合法 JSON");
        assert_eq!(value["schema_version"], CURRENT_SCHEMA_VERSION);
    }

    #[test]
    fn should_persist_connection_and_reload() {
        let (dir, store) = store();
        let id = store.save(&sample("web"), true).expect("保存应成功");
        assert_eq!(store.list(None, "").len(), 1);

        drop(store);
        let outcome = ConfigStore::load(dir.path()).expect("重新加载");
        let conn = outcome.store.get(&id).expect("应能取回");
        assert_eq!(conn.name, "web");
        assert_eq!(conn.port, 22);
        assert!(conn.created_at > 0);
    }

    #[test]
    fn should_reject_duplicate_name_in_same_group() {
        let (_dir, store) = store();
        store.save(&sample("web"), true).expect("首次保存");
        let error = store.save(&sample("WEB"), true).expect_err("应拒绝");
        assert_eq!(error.code, "E-CFG-004");
        assert_eq!(error.hint_ref.as_deref(), Some("conn.name"));
    }

    #[test]
    fn should_reject_invalid_port_with_field_name() {
        let (_dir, store) = store();
        let mut conn = sample("web");
        conn.port = 65_536;
        let error = store.save(&conn, true).expect_err("应拒绝");
        assert_eq!(error.hint_ref.as_deref(), Some("conn.port"));
    }

    #[test]
    fn should_duplicate_with_copy_suffix_and_clear_credentials() {
        let (_dir, store) = store();
        let mut original = sample("web");
        original.auth.remember = true;
        original.auth.password_ref = Some("ref".to_owned());
        let id = store.save(&original, true).expect("保存");
        let copy = store.duplicate(&id).expect("复制");
        let copied = store.get(&copy).expect("取回副本");
        assert_eq!(copied.name, "web 副本");
        assert_eq!(copied.auth.password_ref, None);
        let second = store.duplicate(&id).expect("再次复制");
        assert_eq!(store.get(&second).expect("取回").name, "web 副本 2");
    }

    #[test]
    fn should_move_group_children_to_parent_when_deleted() {
        let (_dir, store) = store();
        let parent = store.create_group(None, "生产", None).expect("建父组");
        let child = store
            .create_group(Some(&parent), "华东", None)
            .expect("建子组");
        let mut conn = sample("web");
        conn.group_id = Some(parent.clone());
        store.save(&conn, true).expect("保存连接");
        let mut nested = sample("db");
        nested.group_id = Some(child.clone());
        store.save(&nested, true).expect("保存嵌套连接");

        store.delete_group(&parent).expect("删除父组");
        let snapshot = store.snapshot();
        assert_eq!(snapshot.groups.len(), 1, "子分组应上移到根级，不级联删除");
        assert_eq!(snapshot.groups[0].parent_id, None);
        let web = snapshot
            .connections
            .iter()
            .find(|conn| conn.name == "web")
            .expect("父组里的连接应保留");
        assert_eq!(web.group_id, None, "父组连接应上移到根级");
        let db = snapshot
            .connections
            .iter()
            .find(|conn| conn.name == "db")
            .expect("子组里的连接应保留");
        assert_eq!(
            db.group_id.as_deref(),
            Some(snapshot.groups[0].id.as_str()),
            "子组连接随子组上移，归属不变"
        );
    }

    #[test]
    fn should_reject_group_cycle() {
        let (_dir, store) = store();
        let root = store.create_group(None, "A", None).expect("建根组");
        let child = store.create_group(Some(&root), "B", None).expect("建子组");
        let error = store
            .move_group(&root, Some(&child), 0)
            .expect_err("应拒绝");
        assert_eq!(error.code, "E-CFG-005");
    }

    #[test]
    fn should_reject_duplicate_sibling_group_name() {
        let (_dir, store) = store();
        store.create_group(None, "生产", None).expect("建组");
        let error = store.create_group(None, "生产", None).expect_err("应拒绝");
        assert_eq!(error.code, "E-CFG-005");
    }

    #[test]
    fn should_migrate_legacy_file_and_keep_backup() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let legacy = serde_json::json!({
            "groups": [{ "id": "g1", "name": "生产" }],
            "connections": [{
                "id": "c1", "name": "web", "host": "10.0.0.1", "port": 22, "user": "root",
                "auth": { "kind": "password" }
            }]
        });
        std::fs::write(&path, serde_json::to_vec(&legacy).expect("序列化")).expect("写文件");

        let outcome = ConfigStore::load(dir.path()).expect("加载");
        assert!(outcome.problems.is_empty(), "成功的迁移不算问题");
        assert!(dir.path().join(BACKUP_NAME).exists(), "迁移前应留 .bak");
        let value: Value =
            serde_json::from_slice(&std::fs::read(&path).expect("读")).expect("解析");
        assert_eq!(value["schema_version"], CURRENT_SCHEMA_VERSION);
        assert_eq!(outcome.store.list(None, "").len(), 1);
    }

    #[test]
    fn should_run_read_only_when_version_is_newer() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        let newer = serde_json::json!({
            "schema_version": CURRENT_SCHEMA_VERSION + 1,
            "groups": [],
            "connections": []
        });
        let bytes = serde_json::to_vec(&newer).expect("序列化");
        std::fs::write(&path, &bytes).expect("写文件");

        let outcome = ConfigStore::load(dir.path()).expect("加载");
        assert!(outcome.store.is_read_only());
        let error = outcome
            .store
            .save(&sample("web"), true)
            .expect_err("只读时拒绝写入");
        assert_eq!(error.code, "E-CFG-001");
        assert_eq!(std::fs::read(&path).expect("读"), bytes, "原文件不得改动");
    }

    #[test]
    fn should_backup_corrupt_file_and_fall_back() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join(FILE_NAME);
        std::fs::write(&path, b"{ not json").expect("写文件");
        let outcome = ConfigStore::load(dir.path()).expect("加载");
        assert!(outcome
            .problems
            .iter()
            .any(|problem| problem.code == ErrorCode::CfgFileCorrupted));
        assert!(dir.path().join(BACKUP_NAME).exists());
        assert!(outcome.store.list(None, "").is_empty());
    }

    #[test]
    fn should_keep_old_data_when_write_fails() {
        let (dir, store) = store();
        let id = store.save(&sample("web"), true).expect("保存");
        let path = dir.path().join(FILE_NAME);
        std::fs::remove_file(&path).expect("删文件");
        std::fs::create_dir(&path).expect("用目录挡住目标路径");
        std::fs::write(path.join("blocker"), b"x").expect("占位");

        let error = store.save(&sample("db"), true).expect_err("应失败");
        assert_eq!(error.code, "E-CFG-003");
        assert_eq!(store.list(None, "").len(), 1, "写失败时内存应保持旧值");
        assert!(store.get(&id).is_ok());
        assert!(
            !dir.path().join("connections.json.tmp").exists(),
            "失败时应清理临时文件"
        );
    }

    #[test]
    fn should_serialize_concurrent_writes_without_corruption() {
        let (dir, store) = store();
        let store = Arc::new(store);
        let id = store.save(&sample("web"), true).expect("保存");
        let mut handles = Vec::new();
        for index in 0..8 {
            let store = Arc::clone(&store);
            let id = id.clone();
            handles.push(std::thread::spawn(move || {
                for round in 0..10 {
                    let mut conn = store.get(&id).expect("取回");
                    conn.note = Some(format!("{index}-{round}"));
                    store.save(&conn, false).expect("保存");
                }
            }));
        }
        for handle in handles {
            handle.join().expect("线程不应 panic");
        }
        let loaded = ConfigStore::load(dir.path()).expect("重新加载");
        assert_eq!(loaded.store.list(None, "").len(), 1, "最终文件应可解析");
        assert!(!dir.path().join("connections.json.tmp").exists());
    }

    #[test]
    fn should_search_thousand_connections_within_budget() {
        let dir = tempfile::tempdir().expect("临时目录");
        let mut data = default_file();
        for index in 0..1000 {
            let mut conn = sample(&format!("web-{index:04}"));
            conn.id = format!("c{index}");
            conn.host = format!("10.0.{}.{}", index / 250, index % 250);
            conn.order = index as i64;
            data.connections.push(conn);
        }
        let path = dir.path().join(FILE_NAME);
        std::fs::write(&path, serde_json::to_vec(&data).expect("序列化")).expect("写文件");
        let store = ConfigStore::load(dir.path()).expect("加载").store;

        let started = Instant::now();
        let hits = store.list(None, "web-0999");
        let elapsed = started.elapsed();
        assert_eq!(hits.len(), 1);
        assert!(
            elapsed.as_millis() < 200,
            "搜索 1000 条耗时 {}ms，超出 200ms 预算",
            elapsed.as_millis()
        );
    }

    #[test]
    fn should_touch_last_used() {
        let (_dir, store) = store();
        let id = store.save(&sample("web"), true).expect("保存");
        store.touch(&id).expect("记录使用");
        assert_eq!(store.recent(5).len(), 1);
        assert!(store.get(&id).expect("取回").last_used_at.is_some());
    }
}
