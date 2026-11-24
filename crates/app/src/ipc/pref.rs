//! `pref_snapshot`：偏好快照与有效值。
//!
//! Ref: TASK-0004 / DD-0001 5.1 API-042、FR-058
//!
//! 前端在首次渲染前调用一次，用返回的有效值套用主题与缩放。

use lithterm_core::{AppError, PrefsSnapshot};

use crate::HostState;

/// 返回偏好快照。幂等；配置读取接入后仍保持「一次调用拿全量」的语义。
#[tauri::command]
pub fn pref_snapshot(state: tauri::State<'_, HostState>) -> Result<PrefsSnapshot, AppError> {
    Ok(state.prefs().clone())
}
