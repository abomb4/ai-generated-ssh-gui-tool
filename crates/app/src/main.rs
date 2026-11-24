//! 应用入口：解析参数、调用宿主装配、把启动错误转成退出码。
//!
//! Ref: TASK-0004 / DD-0001 4.2.1「启动与退出」

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::ExitCode;

fn main() -> ExitCode {
    let args = std::env::args_os().skip(1).collect();
    match lithterm_app::run(args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            // 此时日志系统可能尚未就绪，错误必须同时写到 stderr
            eprintln!(
                "{} {}：{}",
                error.code,
                error.message,
                error.detail.unwrap_or_default()
            );
            ExitCode::FAILURE
        }
    }
}
