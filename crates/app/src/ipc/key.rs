//! 快捷键绑定命令。
//!
//! Ref: TASK-0022 / FR-032、DD-0001 5.1 API-061 至 API-063、4.1.5「配置仓储」
//!
//! 命令只做参数转交；组合键归一、上限、同动作去重与同作用域冲突判定都在核心层仓储。
//! 出厂绑定与动作注册表在前端，「是否失效」也由前端按注册表判定，宿主只存取用户绑定。

use lithterm_core::{AppError, Keybinding};
use tauri::State;

use crate::HostState;

/// API-061：返回用户绑定数组，按文件顺序。
#[tauri::command]
pub fn key_list(state: State<'_, HostState>) -> Vec<Keybinding> {
    state.keymap().list()
}

/// API-062：保存一个动作的绑定；组合键为空表示显式不绑定。
#[tauri::command]
pub fn key_save(state: State<'_, HostState>, binding: Keybinding) -> Result<(), AppError> {
    state.keymap().save(binding)
}

/// API-063：删除指定动作的绑定；传空数组表示全部重置，恢复出厂绑定。
#[tauri::command]
pub fn key_reset(state: State<'_, HostState>, action_ids: Vec<String>) -> Result<(), AppError> {
    state.keymap().reset(&action_ids)
}
