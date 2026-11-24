//! 构建脚本：生成 Tauri 需要的上下文（图标、权限 schema、资源内嵌清单）。
//!
//! Ref: TASK-0004 / DD-0001 2.4「构建与打包」

fn main() {
    tauri_build::build();
}
