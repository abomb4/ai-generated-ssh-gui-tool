//! 系统主题读取。
//!
//! Ref: TASK-0004 / DD-0001 4.3.7 取用规则 3、FR-039
//!
//! 本切片只在启动时读一次系统主题，用于把 `ui.theme = auto` 解析成实际主题；
//! 运行期跟随（系统主题变化 2s 内生效）与 `prefs:changed` 事件随 S9 的设置页接入。

use tauri::{Theme, WebviewWindow};

/// 系统当前是否使用暗色主题。读不到时按亮色处理（安全默认，不闪黑屏）。
pub fn is_dark(window: &WebviewWindow) -> bool {
    match window.theme() {
        Ok(Theme::Dark) => true,
        Ok(_) => false,
        Err(error) => {
            tracing::warn!(%error, "读取系统主题失败，按亮色处理");
            false
        }
    }
}
