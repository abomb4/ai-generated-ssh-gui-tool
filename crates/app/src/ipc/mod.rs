//! IPC 命令注册与错误序列化。
//!
//! Ref: TASK-0004 / DD-0001 4.2.3「IPC 注册与错误序列化」、5.1「跨层命令」
//!
//! 命令名、入参、出参与接口契约表一致；返回值一律 `Result<T, AppError>`。

pub mod app;
pub mod conn;
pub mod cred;
pub mod dialog;
pub mod key;
pub mod pref;
pub mod session;
pub mod snippet;

pub use app::{app_info, AppInfo};
pub use pref::pref_snapshot;
