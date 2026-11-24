//! 连接库命令（CMP-011）。
//!
//! Ref: DD-0001 5.1 API-007 至 API-013、API-038、API-050 至 API-053、API-073
//!
//! 命令只做参数转交与事件广播；校验、落盘与排序都在核心层仓储完成。

use lithterm_core::{
    AppError, ConfigSnapshot, ConnChangeKind, ConnChanged, Connection, ConnectionView,
    CredentialKind,
};
use tauri::{AppHandle, Emitter, State};

use crate::HostState;

/// 广播 `conn:changed`，失败只记日志（界面可重新拉取）。
fn emit_changed(app: &AppHandle, change: ConnChangeKind, ids: Vec<String>) {
    if let Err(error) = app.emit("conn:changed", ConnChanged { change, ids }) {
        tracing::warn!(%error, "发送 conn:changed 失败");
    }
}

/// API-038：配置快照。
#[tauri::command]
pub fn cfg_read(state: State<'_, HostState>) -> ConfigSnapshot {
    let snapshot = state.config().snapshot();
    tracing::debug!(
        groups = snapshot.groups.len(),
        connections = snapshot.connections.len(),
        "cfg_read"
    );
    snapshot
}

/// API-007：连接视图数组，可按分组与查询串过滤。
#[tauri::command]
pub fn conn_list(
    state: State<'_, HostState>,
    group_id: Option<String>,
    query: Option<String>,
) -> Vec<ConnectionView> {
    let rows = state
        .config()
        .list(group_id.as_deref(), query.as_deref().unwrap_or_default());
    tracing::debug!(count = rows.len(), "conn_list");
    rows
}

/// API-008：取单条连接，用于编辑器回填。
#[tauri::command]
pub fn conn_get(state: State<'_, HostState>, id: String) -> Result<Connection, AppError> {
    state.config().get(&id)
}

/// API-009：新建或保存连接，返回连接标识。
#[tauri::command]
pub fn conn_save(
    app: AppHandle,
    state: State<'_, HostState>,
    connection: Connection,
    is_new: bool,
) -> Result<String, AppError> {
    let id = state.config().save(&connection, is_new)?;
    emit_changed(
        &app,
        if is_new {
            ConnChangeKind::Created
        } else {
            ConnChangeKind::Updated
        },
        vec![id.clone()],
    );
    Ok(id)
}

/// API-010：删除连接；配置先落盘，再删凭据。
#[tauri::command]
pub fn conn_delete(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
    delete_credentials: bool,
) -> Result<(), AppError> {
    let removed = state.config().delete(&id)?;

    let mut credential_error = None;
    if delete_credentials {
        for kind in [CredentialKind::Password, CredentialKind::Passphrase] {
            if let Err(error) = state.credentials().delete_with_compensation(&id, kind) {
                credential_error.get_or_insert(error);
            }
        }
    }

    // 配置已删除，先让界面刷新，再报凭据失败
    emit_changed(&app, ConnChangeKind::Deleted, vec![removed.id]);

    match credential_error {
        Some(error) => Err(error),
        None => Ok(()),
    }
}

/// API-011：移动连接到目标分组并插入指定位置。
#[tauri::command]
pub fn conn_move(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
    group_id: Option<String>,
    index: usize,
) -> Result<(), AppError> {
    state
        .config()
        .move_connection(&id, group_id.as_deref(), index)?;
    emit_changed(&app, ConnChangeKind::Moved, vec![id]);
    Ok(())
}

/// API-012：复制连接，返回新标识。
#[tauri::command]
pub fn conn_duplicate(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
) -> Result<String, AppError> {
    let copy = state.config().duplicate(&id)?;
    emit_changed(&app, ConnChangeKind::Created, vec![copy.clone()]);
    Ok(copy)
}

/// API-013：最近使用的连接。
#[tauri::command]
pub fn conn_recent(state: State<'_, HostState>, limit: usize) -> Vec<ConnectionView> {
    state.config().recent(limit)
}

/// API-050：新建分组。
#[tauri::command]
pub fn group_create(
    app: AppHandle,
    state: State<'_, HostState>,
    parent_id: Option<String>,
    name: String,
    index: Option<usize>,
) -> Result<String, AppError> {
    let id = state
        .config()
        .create_group(parent_id.as_deref(), &name, index)?;
    emit_changed(&app, ConnChangeKind::GroupCreated, vec![id.clone()]);
    Ok(id)
}

/// API-051：重命名分组。
#[tauri::command]
pub fn group_rename(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
    name: String,
) -> Result<(), AppError> {
    state.config().rename_group(&id, &name)?;
    emit_changed(&app, ConnChangeKind::GroupRenamed, vec![id]);
    Ok(())
}

/// API-052：删除分组，子项上移。
#[tauri::command]
pub fn group_delete(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
) -> Result<(), AppError> {
    state.config().delete_group(&id)?;
    emit_changed(&app, ConnChangeKind::GroupDeleted, vec![id]);
    Ok(())
}

/// API-053：移动分组。
#[tauri::command]
pub fn group_move(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
    parent_id: Option<String>,
    index: usize,
) -> Result<(), AppError> {
    state
        .config()
        .move_group(&id, parent_id.as_deref(), index)?;
    emit_changed(&app, ConnChangeKind::GroupMoved, vec![id]);
    Ok(())
}
