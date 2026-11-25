//! 主窗口创建与显示时机。
//!
//! Ref: TASK-0004 / DD-0001 4.2.2「窗口、菜单与平台能力」、ARCH-0001 4.3
//!
//! 窗口默认值固定：1280×800、主屏居中、不记忆几何（FR-017）。创建时 `visible = false`，
//! 前端首帧渲染完成后再显示，避免白屏；同时留一个定时兜底，防止前端异常时窗口永不出现。
//! WebView 用户数据目录指向 `<数据目录>/webview/`，使不同数据目录的实例互不锁死。

use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

use lithterm_core::{AppError, ErrorCode};
use tauri::webview::PageLoadEvent;
use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::ipc::dialog::DIALOG_WINDOW_LABEL;

/// 主窗口标识；能力文件的 `windows` 字段与之一致。
pub const MAIN_WINDOW_LABEL: &str = "main";

/// 窗口标题（无会话时只显示简称）
const WINDOW_TITLE: &str = "LithTerm";
/// 便携模式的标题后缀
const PORTABLE_SUFFIX: &str = "（便携）";
/// 默认宽度（DD-0001 4.3.5 默认布局）
const DEFAULT_WIDTH: f64 = 1280.0;
/// 默认高度
const DEFAULT_HEIGHT: f64 = 800.0;
/// 最小宽度：低于此值窗格过窄，分隔条无法拖回
const MIN_WIDTH: f64 = 900.0;
/// 最小高度
const MIN_HEIGHT: f64 = 560.0;
/// 兜底显示延迟
const FAILSAFE_DELAY: Duration = Duration::from_secs(3);
/// 对话框窗口预建延迟：主窗口显示后错峰创建，不占冷启动预算
const DIALOG_WARMUP_DELAY: Duration = Duration::from_secs(1);
/// 对话框窗口标题
const CONFIRM_TITLE: &str = "LithTerm";
/// 对话框窗口宽度（DD-0001 4.3.1）
pub const CONFIRM_WIDTH: f64 = 380.0;
/// 对话框窗口低档高度
pub const CONFIRM_HEIGHT_SHORT: f64 = 160.0;
/// 对话框窗口高档高度
pub const CONFIRM_HEIGHT_TALL: f64 = 240.0;
/// 对话框窗口加载的页面地址，前端按该哈希只渲染确认内容
const CONFIRM_URL: &str = "index.html#/dialog-confirm";
/// 对话框窗口的 WebView 用户数据目录；预建时记录，兜底重建时复用
static DIALOG_DATA_DIR: OnceLock<PathBuf> = OnceLock::new();

/// 创建主窗口。
pub fn create_main(
    app: &App,
    webview_data_dir: &std::path::Path,
    portable: bool,
) -> Result<WebviewWindow, AppError> {
    let title = if portable {
        format!("{WINDOW_TITLE}{PORTABLE_SUFFIX}")
    } else {
        WINDOW_TITLE.to_owned()
    };

    let builder = WebviewWindowBuilder::new(app, MAIN_WINDOW_LABEL, WebviewUrl::App("index.html".into()))
            .title(title)
            .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
            .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
            .center()
            .resizable(true)
            .visible(false)
            // 隐藏窗口里 rAF 与定时器会被冻结，前端自己调 show() 不可靠，
            // 因此「首帧后显示」由页面加载完成事件驱动
            .on_page_load(|webview, payload| {
                tracing::info!(url = %payload.url(), "页面加载");
                if matches!(payload.event(), PageLoadEvent::Finished) {
                    if let Err(error) = webview.show() {
                        tracing::error!(%error, "页面加载完成后显示窗口失败");
                    }
                }
            });

    #[cfg(windows)]
    let builder = builder.data_directory(webview_data_dir.to_path_buf());
    // Windows 上 WebView2 的拖放处理器会替换页面内的 HTML5 拖拽，必须关掉标签拖拽才能触发（FR-013）；
    // 代价是宿主的 DragDropEvent 不再触发，S8 文件面板需要时再改用指针拖拽或其它通道。
    let builder = builder.disable_drag_drop_handler();
    #[cfg(not(windows))]
    let _ = webview_data_dir;

    builder.build().map_err(|error| {
        AppError::new(ErrorCode::IntlInvariantBroken)
            .with_detail(format!("主窗口创建失败：{error}"))
    })
}

/// 兜底显示：正常情况下窗口在页面加载完成时已显示；若 3s 后仍不可见，
/// 说明加载事件没到达（资源缺失、WebView 异常），由宿主强制显示并记 warn。
pub fn schedule_failsafe_show(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(FAILSAFE_DELAY);
        let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
            tracing::warn!("兜底显示时找不到主窗口");
            return;
        };
        match window.is_visible() {
            Ok(true) => {}
            Ok(false) => {
                tracing::warn!("前端未在 3s 内显示窗口，改由宿主显示");
                show(&window);
            }
            Err(error) => {
                tracing::warn!(%error, "查询窗口可见性失败");
                show(&window);
            }
        }
    });
}

fn show(window: &WebviewWindow) {
    if let Err(error) = window.show() {
        tracing::error!(%error, "显示主窗口失败");
    }
}

/// 主窗口显示后错峰预建常驻对话框窗口，把首次弹窗的建窗成本从用户点击挪到空闲期。
pub fn schedule_dialog_warmup(app: AppHandle, webview_data_dir: &std::path::Path) {
    let data_dir = webview_data_dir.to_path_buf();
    std::thread::spawn(move || {
        let _ = DIALOG_DATA_DIR.set(data_dir);
        std::thread::sleep(DIALOG_WARMUP_DELAY);
        if let Err(error) = ensure_dialog_window(&app) {
            tracing::warn!(%error, "确认对话框窗口预建失败，首次弹窗时将重建");
        }
    });
}

/// 取常驻对话框窗口；不存在时按预建参数重建。必须在与事件循环不同的线程调用，
/// 在 UI 线程的回调里建窗口会嵌套泵消息，Windows 上直接卡死。
pub fn ensure_dialog_window(app: &AppHandle) -> Result<WebviewWindow, AppError> {
    if let Some(existing) = app.get_webview_window(DIALOG_WINDOW_LABEL) {
        return Ok(existing);
    }
    let builder = dialog_builder(app);
    let builder = match app.get_webview_window(MAIN_WINDOW_LABEL) {
        Some(parent) => builder.parent(&parent).map_err(|error| {
            let detail = format!("确认对话框窗口设置父窗口失败：{error}");
            AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail)
        })?,
        None => builder,
    };
    builder.build().map_err(|error| {
        let detail = format!("确认对话框窗口创建失败：{error}");
        AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail)
    })
}

/// 组装对话框窗口的构建器：无边框、置顶、不进任务栏、隐藏。
fn dialog_builder<R: tauri::Runtime, M: tauri::Manager<R>>(
    app: &M,
) -> WebviewWindowBuilder<'_, R, M> {
    let url = WebviewUrl::App(CONFIRM_URL.into());
    let builder = WebviewWindowBuilder::new(app, DIALOG_WINDOW_LABEL, url)
        .title(CONFIRM_TITLE)
        .inner_size(CONFIRM_WIDTH, CONFIRM_HEIGHT_SHORT)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false);
    #[cfg(windows)]
    let builder = match DIALOG_DATA_DIR.get() {
        Some(data_dir) => builder.data_directory(data_dir.clone()),
        None => builder,
    };
    builder
}
