//! 凭据命令（CMP-012）。
//!
//! Ref: DD-0001 5.1 API-045 至 API-047
//!
//! 明文只在内存与凭据后端之间传递，命令不返回密文。

use lithterm_core::{AppError, CredentialKind};
use tauri::State;

use crate::HostState;

/// API-045：保存密文。
#[tauri::command]
pub fn cred_store(
    state: State<'_, HostState>,
    connection_id: String,
    kind: CredentialKind,
    secret: String,
) -> Result<(), AppError> {
    state.credentials().store(&connection_id, kind, &secret)
}

/// API-046：删除密文，条目不存在视为成功。
#[tauri::command]
pub fn cred_delete(
    state: State<'_, HostState>,
    connection_id: String,
    kind: CredentialKind,
) -> Result<(), AppError> {
    state.credentials().delete(&connection_id, kind)
}

/// API-047：查询存在性，不读密文。
#[tauri::command]
pub fn cred_exists(
    state: State<'_, HostState>,
    connection_id: String,
    kind: CredentialKind,
) -> Result<bool, AppError> {
    state.credentials().exists(&connection_id, kind)
}
