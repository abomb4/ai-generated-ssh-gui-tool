//! 快捷命令命令（CMP-011）。
//!
//! Ref: TASK-0024 / FR-025、FR-027
//! Ref: DD-0001 5.1 API-054 至 API-057、4.3.6「危险模式表」
//!
//! 命令只做参数转交；校验、危险标记与排序都在核心层仓储完成。

use lithterm_core::{AppError, QuickCommand};
use tauri::State;

use crate::HostState;

/// API-054：快捷命令数组，可按分组过滤。
#[tauri::command]
pub fn snippet_list(state: State<'_, HostState>, group: Option<String>) -> Vec<QuickCommand> {
    let rows = state.snippets().list(group.as_deref());
    tracing::debug!(count = rows.len(), "snippet_list");
    rows
}

/// API-055：新建或保存快捷命令，返回命令标识。
#[tauri::command]
pub fn snippet_save(
    state: State<'_, HostState>,
    command: QuickCommand,
    is_new: bool,
) -> Result<String, AppError> {
    state.snippets().save(command, is_new)
}

/// API-056：删除快捷命令；标识不存在视为成功。
#[tauri::command]
pub fn snippet_delete(state: State<'_, HostState>, id: String) -> Result<(), AppError> {
    state.snippets().delete(&id)
}

/// API-057：把命令移动到目标分组的指定位置，跨组与组内排序共用。
#[tauri::command]
pub fn snippet_reorder(
    state: State<'_, HostState>,
    id: String,
    group: Option<String>,
    index: usize,
) -> Result<(), AppError> {
    state.snippets().reorder(&id, group.as_deref(), index)
}
