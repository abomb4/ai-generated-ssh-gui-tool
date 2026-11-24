//! `app_info`：只读诊断信息。
//!
//! Ref: TASK-0004 / DD-0001 5.1 API-001、4.2.1 启动顺序第 2 步

use lithterm_core::AppError;
use serde::Serialize;
use ts_rs::TS;

use crate::{BuildFlavor, HostState};

/// 应用身份与环境。前端首帧用它显示版本与数据目录，并判断构建变体。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct AppInfo {
    /// 应用版本，与 `Cargo.toml` 同源
    pub version: String,
    /// 构建变体：安装版或免安装版
    pub build_flavor: BuildFlavor,
    /// 配置根：配置文件与 `known_hosts` 所在目录
    pub config_dir: String,
    /// 数据根：WebView 用户数据目录的父目录
    pub data_dir: String,
    /// 平台标识，取 `std::env::consts::OS`
    pub platform: String,
    /// 架构标识，取 `std::env::consts::ARCH`
    pub arch: String,
}

/// 返回只读诊断信息。幂等，无副作用。
#[tauri::command]
pub fn app_info(state: tauri::State<'_, HostState>) -> Result<AppInfo, AppError> {
    Ok(state.info().clone())
}
