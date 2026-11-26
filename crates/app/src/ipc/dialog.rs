//! 确认对话框：系统原生模态对话框的宿主封装。
//!
//! Ref: TASK-0007 / DD-0001 4.3.1「确认对话框」、5.1 API-118
//!
//! 确认类对话框（连接删除、分屏关闭、窗口与退出关闭确认）直接使用
//! `tauri-plugin-dialog` 的系统原生消息对话框（Windows 为 MessageBox，macOS 为
//! NSAlert，Linux 为 GTK 消息框）：独立操作系统模态窗口，自带标题栏可拖动，
//! 父窗口阻塞由系统保证，无自建窗口的生命周期与渲染成本。
//!
//! 线程模型：`blocking_show` 不允许在主线程调用（会冻结应用），命令用 async
//! 加 `spawn_blocking` 把阻塞等待放到独立线程；等待期间 UI 线程照常泵消息。

use lithterm_core::AppError;
use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

/// API-118：弹系统原生确认对话框，用户点确认返回 `true`，取消或关闭返回 `false`。
#[tauri::command]
pub async fn confirm_dialog(
    app: AppHandle,
    title: String,
    message: String,
    confirm_text: String,
    cancel_text: String,
) -> Result<bool, AppError> {
    let confirm_result = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().message(message).title(title).buttons(
            MessageDialogButtons::OkCancelCustom(confirm_text, cancel_text),
        );
        dialog.blocking_show()
    })
    .await
    .map_err(|error| {
        AppError::new(lithterm_core::ErrorCode::IpcInvalidArgument)
            .with_detail(format!("确认对话框任务失败：{error}"))
    })?;
    Ok(confirm_result)
}
