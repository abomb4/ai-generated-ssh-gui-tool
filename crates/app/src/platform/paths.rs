//! 目录解析与创建。
//!
//! Ref: TASK-0004 / ARCH-0001 4.1「数据目录与便携模式」
//!
//! 优先级：`--config-dir` > 便携标记目录（仅免安装构建）> 平台标准用户目录。
//! 标记目录存在但不可写时回退用户模式，并保留失败原因供界面显示（FR-053）。

use std::path::{Path, PathBuf};

use lithterm_core::{AppError, ErrorCode};

use crate::{BuildFlavor, PRODUCT_DIR};

/// 便携标记目录名；与用户模式布局一致，同时承担「配置根」职责。
pub const PORTABLE_DIR_NAME: &str = "portable-config";

/// 解析后的目录集合。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostPaths {
    /// 配置根：`config.json`、连接库、`known_hosts`
    pub config_dir: PathBuf,
    /// 数据根：WebView 用户数据目录所在位置；用户模式下与配置根分离
    pub data_dir: PathBuf,
    /// 日志根：`lithterm-<YYYYMMDD>.log` 所在目录
    pub log_dir: PathBuf,
    /// 缓存根：可随时删除
    pub cache_dir: PathBuf,
    /// WebView 用户数据目录：按数据目录分离，避免不同实例互相锁死
    pub webview_dir: PathBuf,
    /// 是否处于便携模式
    pub portable: bool,
    /// 便携标记不可用时记下的原因；界面据此说明为何没进便携模式
    pub portable_fallback: Option<String>,
}

/// 解析目录并创建必要的子目录。
///
/// `cli_override` 来自 `--config-dir`，`exe_dir` 是当前可执行文件所在目录，
/// 便携标记只在 `flavor == Portable` 时参与判定。
pub fn resolve_paths(
    cli_override: Option<&Path>,
    flavor: BuildFlavor,
    exe_dir: &Path,
) -> Result<HostPaths, AppError> {
    if let Some(dir) = cli_override {
        // WebView2 等平台接口按可执行文件目录解析相对路径，因此覆盖目录必须先转绝对路径
        let absolute = std::path::absolute(dir).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("解析 {} 失败：{error}", dir.display()))
        })?;
        let paths = layout_for(&absolute, false);
        ensure_dirs(&paths)?;
        return Ok(paths);
    }

    let mut portable_fallback = None;
    if let Some(marker) = portable_root(flavor, exe_dir) {
        let candidate = layout_for(&marker, true);
        match ensure_dirs(&candidate) {
            Ok(()) => return Ok(candidate),
            Err(error) => {
                portable_fallback = Some(format!(
                    "便携目录不可写（{}），已回退用户模式",
                    error.message
                ));
            }
        }
    }

    let mut paths = user_paths()?;
    paths.portable_fallback = portable_fallback;
    ensure_dirs(&paths)?;
    Ok(paths)
}

fn layout_for(root: &Path, portable: bool) -> HostPaths {
    HostPaths {
        config_dir: root.to_path_buf(),
        data_dir: root.to_path_buf(),
        log_dir: root.join("logs"),
        cache_dir: root.join("cache"),
        webview_dir: root.join("webview"),
        portable,
        portable_fallback: None,
    }
}

/// 便携根目录；安装版不参与便携判定，`portable-config/` 在安装目录里也不生效。
fn portable_root(flavor: BuildFlavor, exe_dir: &Path) -> Option<PathBuf> {
    if flavor != BuildFlavor::Portable {
        return None;
    }
    portable_marker(exe_dir)
}

/// 便携标记目录位置：Windows 与 Linux 取可执行文件同级；
/// macOS 取 `.app` 包的并列位置（包内不可写，写包内会破坏签名）。
fn portable_marker(exe_dir: &Path) -> Option<PathBuf> {
    let base = if cfg!(target_os = "macos") {
        // <name>.app/Contents/MacOS/LithTerm -> <name>.app 的父目录
        exe_dir.ancestors().nth(3)?
    } else {
        exe_dir
    };
    let marker = base.join(PORTABLE_DIR_NAME);
    marker.is_dir().then_some(marker)
}

fn user_paths() -> Result<HostPaths, AppError> {
    let config_root = dirs::config_dir()
        .ok_or_else(|| missing_root("配置根"))?
        .join(PRODUCT_DIR);
    let local_root = dirs::data_local_dir()
        .ok_or_else(|| missing_root("本地数据根"))?
        .join(PRODUCT_DIR);
    let cache_root = dirs::cache_dir()
        .ok_or_else(|| missing_root("缓存根"))?
        .join(PRODUCT_DIR);

    // 日志根独立于配置根：Windows 落本地数据根，macOS 与配置根同处，
    // Linux 落 XDG_STATE_HOME（ARCH-0001 4.1 的平台表）。
    #[cfg(windows)]
    let log_dir = local_root.join("logs");
    #[cfg(target_os = "macos")]
    let log_dir = config_root.join("logs");
    #[cfg(all(unix, not(target_os = "macos")))]
    let log_dir = dirs::state_dir()
        .ok_or_else(|| missing_root("状态根"))?
        .join(PRODUCT_DIR)
        .join("logs");

    #[cfg(windows)]
    let data_dir = local_root;
    #[cfg(not(windows))]
    let data_dir = config_root.clone();

    Ok(HostPaths {
        webview_dir: data_dir.join("webview"),
        config_dir: config_root,
        data_dir,
        log_dir,
        cache_dir: cache_root,
        portable: false,
        portable_fallback: None,
    })
}

fn missing_root(what: &str) -> AppError {
    AppError::new(ErrorCode::PlatDataDirNotWritable).with_detail(format!("无法定位{what}"))
}

fn ensure_dirs(paths: &HostPaths) -> Result<(), AppError> {
    for dir in [
        &paths.config_dir,
        &paths.log_dir,
        &paths.cache_dir,
        &paths.webview_dir,
    ] {
        std::fs::create_dir_all(dir).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("创建 {} 失败：{error}", dir.display()))
        })?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_use_cli_dir_as_every_root_when_override_given() {
        let workspace = tempfile::tempdir().expect("临时目录必须可创建");
        let target = workspace.path().join("isolated");

        let paths = resolve_paths(Some(&target), BuildFlavor::Installer, workspace.path())
            .expect("覆盖目录必须可解析");

        assert_eq!(paths.config_dir, target);
        assert_eq!(paths.log_dir, target.join("logs"));
        assert_eq!(paths.webview_dir, target.join("webview"));
        assert!(!paths.portable);
    }

    #[test]
    fn should_enter_portable_mode_when_marker_exists_in_portable_flavor() {
        let workspace = tempfile::tempdir().expect("临时目录必须可创建");
        let marker = workspace.path().join(PORTABLE_DIR_NAME);
        std::fs::create_dir_all(&marker).expect("标记目录必须可创建");

        let paths = resolve_paths(None, BuildFlavor::Portable, workspace.path())
            .expect("便携目录必须可解析");

        assert!(paths.portable);
        assert_eq!(paths.config_dir, marker);
        assert!(paths.portable_fallback.is_none());
    }

    #[test]
    fn should_ignore_marker_when_flavor_is_installer() {
        let workspace = tempfile::tempdir().expect("临时目录必须可创建");
        std::fs::create_dir_all(workspace.path().join(PORTABLE_DIR_NAME))
            .expect("标记目录必须可创建");

        assert_eq!(
            portable_root(BuildFlavor::Installer, workspace.path()),
            None,
            "安装版一律不启用便携模式"
        );
        assert_eq!(
            portable_root(BuildFlavor::Portable, workspace.path()),
            Some(workspace.path().join(PORTABLE_DIR_NAME))
        );
    }
}
