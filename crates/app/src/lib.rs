//! 宿主层装配：启动序列、状态注入与 Tauri 运行时。
//!
//! Ref: TASK-0004、TASK-0014 / FR-059、FR-060、DD-0001 4.2「宿主层」、ARCH-0001 4.3「实例模型与配置隔离」
//! Ref: TASK-0024 / FR-025（快捷命令仓储装载与 `HostState` 注入）

pub mod diag;
pub mod ipc;
pub mod platform;
pub mod single_instance;
pub mod startup;
pub mod window;

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use lithterm_core::{
    AppError, ConfigStore, CredentialService, ErrorCode, KeymapStore, PrefsSnapshot, SnippetStore,
};
use serde::Serialize;
use tauri::{Listener, Manager};
use ts_rs::TS;

/// 路径令牌：数据目录、缓存目录、钥匙串服务名统一用它（DD-0001 2.1）
pub const PRODUCT_DIR: &str = "lithterm";

/// 构建变体，编译期注入；运行期只读（DD-0001 2.4）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum BuildFlavor {
    /// 安装包构建
    Installer,
    /// 免安装构建，只有它能进便携模式
    Portable,
}

impl BuildFlavor {
    /// 读取编译期注入的 `BUILD_FLAVOR`，未注入时按安装版处理。
    pub fn current() -> Self {
        match option_env!("BUILD_FLAVOR") {
            Some("portable") => Self::Portable,
            _ => Self::Installer,
        }
    }
}

/// 宿主注入给 IPC 命令的只读状态。
pub struct HostState {
    info: ipc::AppInfo,
    prefs: PrefsSnapshot,
    config: Arc<ConfigStore>,
    keymap: Arc<KeymapStore>,
    snippets: Arc<SnippetStore>,
    credentials: Arc<CredentialService>,
    sessions: Arc<ipc::session::SessionManager>,
}

impl HostState {
    /// 由启动序列的解析结果构造。
    pub fn new(
        info: ipc::AppInfo,
        prefs: PrefsSnapshot,
        config: Arc<ConfigStore>,
        keymap: Arc<KeymapStore>,
        snippets: Arc<SnippetStore>,
        credentials: Arc<CredentialService>,
    ) -> Self {
        Self {
            info,
            prefs,
            config,
            keymap,
            snippets,
            credentials,
            sessions: Arc::new(ipc::session::SessionManager::new()),
        }
    }

    /// 只读诊断信息
    pub fn info(&self) -> &ipc::AppInfo {
        &self.info
    }

    /// 偏好快照与有效值
    pub fn prefs(&self) -> &PrefsSnapshot {
        &self.prefs
    }

    /// 连接库仓储
    pub fn config(&self) -> &ConfigStore {
        &self.config
    }

    /// 快捷键绑定仓储
    pub fn keymap(&self) -> &KeymapStore {
        &self.keymap
    }

    /// 快捷命令仓储
    pub fn snippets(&self) -> &SnippetStore {
        &self.snippets
    }

    /// 凭据服务
    pub fn credentials(&self) -> &CredentialService {
        &self.credentials
    }

    /// 会话表
    pub fn sessions(&self) -> &ipc::session::SessionManager {
        &self.sessions
    }

    /// 会话表的共享句柄，供会话任务结束时注销自身。
    pub fn sessions_handle(&self) -> &Arc<ipc::session::SessionManager> {
        &self.sessions
    }
}

/// 启动应用。返回即进程结束；错误只在启动早期（目录、互斥、日志）出现。
pub fn run(args: Vec<OsString>) -> Result<(), AppError> {
    startup::mark_origin();

    // 1. 命令行
    let cli = single_instance::CliArgs::parse(args);

    // 2. 数据目录
    let flavor = BuildFlavor::current();
    let exe_dir = executable_dir();
    let paths = platform::resolve_paths(cli.config_dir.as_deref(), flavor, &exe_dir)?;

    // 3. 单实例：同一数据目录已有实例时直接退出（参数转交随 S3 接入）
    let instance = match single_instance::acquire(&paths.config_dir)? {
        single_instance::AcquireOutcome::Acquired(guard) => guard,
        single_instance::AcquireOutcome::AlreadyRunning => {
            eprintln!(
                "LithTerm 已在该数据目录下运行：{}",
                paths.config_dir.display()
            );
            return Ok(());
        }
    };

    // 4. 日志
    diag::init(&paths.log_dir, DEFAULT_LOG_LEVEL)?;
    for ignored in &cli.ignored {
        tracing::debug!(argument = ignored.as_str(), "忽略未知命令行参数");
    }
    tracing::info!(
        version = env!("CARGO_PKG_VERSION"),
        flavor = ?flavor,
        config_dir = %paths.config_dir.display(),
        data_dir = %paths.data_dir.display(),
        portable = paths.portable,
        debug = cfg!(debug_assertions),
        "启动"
    );
    startup::mark("logging_ready");
    if let Some(reason) = &paths.portable_fallback {
        tracing::warn!(reason = reason.as_str(), "便携模式不可用");
    }

    // 4.5 加载连接库：失败与迁移问题只记日志，不阻断启动
    let config = ConfigStore::load(&paths.config_dir).inspect_err(|error| {
        tracing::error!(
            detail = error.detail.as_deref().unwrap_or_default(),
            "连接库加载失败"
        );
    })?;
    for problem in &config.problems {
        tracing::warn!(
            code = %problem.code,
            message = problem.message,
            backup = problem.backup.as_ref().map(|path| path.display().to_string()),
            "连接库启动检查"
        );
    }
    let config = config.store;
    startup::mark("config_loaded");

    // 4.7 加载快捷键绑定：与连接库一样，问题只记日志，不阻断启动
    let keymap = KeymapStore::load(&paths.config_dir).inspect_err(|error| {
        tracing::error!(
            detail = error.detail.as_deref().unwrap_or_default(),
            "快捷键配置加载失败"
        );
    })?;
    for problem in &keymap.problems {
        tracing::warn!(
            code = %problem.code,
            message = problem.message,
            backup = problem.backup.as_ref().map(|path| path.display().to_string()),
            "快捷键配置启动检查"
        );
    }
    let keymap = keymap.store;
    startup::mark("keymap_loaded");

    // 4.8 加载快捷命令：损坏时回退空集并保留备份，问题只记日志，不阻断启动
    let snippets = SnippetStore::load(&paths.config_dir).inspect_err(|error| {
        tracing::error!(
            detail = error.detail.as_deref().unwrap_or_default(),
            "快捷命令配置加载失败"
        );
    })?;
    for problem in &snippets.problems {
        tracing::warn!(
            code = %problem.code,
            message = problem.message,
            backup = problem.backup.as_ref().map(|path| path.display().to_string()),
            "快捷命令配置启动检查"
        );
    }
    let snippets = snippets.store;
    startup::mark("snippets_loaded");

    // 4.6 凭据服务：本轮走内存降级（DD 4.1.6 第 4 条）
    let credentials = CredentialService::degraded();
    let retried = credentials.flush_pending();
    if retried > 0 {
        tracing::info!(retried, "凭据补偿队列已处理");
    }

    // 5. 只读诊断信息，供 `app_info` 原样返回
    let info = ipc::AppInfo {
        version: env!("CARGO_PKG_VERSION").to_owned(),
        build_flavor: flavor,
        config_dir: paths.config_dir.display().to_string(),
        data_dir: paths.data_dir.display().to_string(),
        platform: std::env::consts::OS.to_owned(),
        arch: std::env::consts::ARCH.to_owned(),
    };

    // 6. 运行时与窗口
    startup::mark("host_ready");
    tauri::Builder::default()
        // 终端复制/粘贴走原生剪贴板：WebView2 的 navigator.clipboard 会弹站点权限提示
        .plugin(tauri_plugin_clipboard_manager::init())
        // 确认类对话框走系统原生消息对话框（DD-0001 4.3.1）
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            startup::mark("setup_enter");
            // 先订阅前端打点，再建窗，避免丢掉最早的 `module_start` 事件
            let app_handle = app.handle().clone();
            app.listen(startup::FRONTEND_MARK_EVENT, move |event| {
                let mark = match startup::frontend_mark(event.payload()) {
                    Some(mark) => mark,
                    None => return,
                };
                if mark.stage == startup::SHELL_READY_STAGE {
                    window::reveal_after_shell_ready(&app_handle, mark.dark);
                }
            });

            let window = window::create_main(app, &paths.webview_dir, paths.portable)?;
            startup::mark("window_created");
            let system_dark = platform::theme::is_dark(&window);
            startup::mark("theme_resolved");
            window::apply_theme_background(&window, system_dark);

            // `config.json` 的读写随 S9 的设置页接入；本切片偏好仍取内置默认值
            let prefs = lithterm_core::resolve_snapshot(&BTreeMap::new(), system_dark);

            app.manage(HostState::new(
                info,
                prefs,
                Arc::new(config),
                Arc::new(keymap),
                Arc::new(snippets),
                Arc::new(credentials),
            ));
            app.manage(instance);
            platform::memory::start(app.handle().clone());
            window::schedule_failsafe_show(app.handle().clone());
            startup::mark("setup_done");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ipc::app::app_info,
            ipc::pref::pref_snapshot,
            ipc::conn::cfg_read,
            ipc::conn::conn_list,
            ipc::conn::conn_get,
            ipc::conn::conn_save,
            ipc::conn::conn_delete,
            ipc::conn::conn_move,
            ipc::conn::conn_duplicate,
            ipc::conn::conn_recent,
            ipc::conn::group_create,
            ipc::conn::group_rename,
            ipc::conn::group_delete,
            ipc::conn::group_move,
            ipc::key::key_list,
            ipc::key::key_save,
            ipc::key::key_reset,
            ipc::snippet::snippet_list,
            ipc::snippet::snippet_save,
            ipc::snippet::snippet_delete,
            ipc::snippet::snippet_reorder,
            ipc::cred::cred_store,
            ipc::cred::cred_delete,
            ipc::cred::cred_exists,
            ipc::session::session_open,
            ipc::session::session_reconnect,
            ipc::session::session_close,
            ipc::session::session_cancel,
            ipc::session::session_list,
            ipc::session::session_send_text,
            ipc::session::session_resize,
            ipc::session::session_set_encoding,
            ipc::session::session_auth_reply,
            ipc::session::session_hostkey_reply,
            ipc::session::term_input,
            ipc::session::term_ack,
            ipc::dialog::confirm_dialog
        ])
        .run(tauri::generate_context!())
        .map_err(|error| {
            AppError::new(ErrorCode::IntlInvariantBroken)
                .with_detail(format!("Tauri 运行时退出：{error}"))
        })
}

/// `log.level` 的缺省值（DD-0001 6.2）；配置仓储接入后改为读配置。
const DEFAULT_LOG_LEVEL: &str = "info";

fn executable_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_default_to_installer_when_flavor_is_not_injected() {
        assert_eq!(BuildFlavor::current(), BuildFlavor::Installer);
    }
}
