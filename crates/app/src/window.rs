//! 主窗口创建与显示时机。
//!
//! Ref: TASK-0004 / DD-0001 4.2.2「窗口、菜单与平台能力」、ARCH-0001 4.3
//!
//! 窗口默认值固定：1280×800、主屏居中、不记忆几何（FR-017）。创建时 `visible = false`，
//! 等前端主体框架挂载完成后再显示，并先按有效主题设置背景，保证第一帧就是界面本身。
//! 同时留一个定时兜底，防止前端异常时窗口永不出现。
//! WebView 用户数据目录指向 `<数据目录>/webview/`，使不同数据目录的实例互不锁死。

use std::time::Duration;

use lithterm_core::{AppError, ErrorCode};
use tauri::webview::PageLoadEvent;
use tauri::window::Color;
use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::startup;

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
/// 暗色主题的窗口默认背景，取 `web/src/styles/tokens.css` 的 `--bg-0`（#14161a）。
const BACKGROUND_DARK: Color = Color(0x14, 0x16, 0x1a, 0xff);
/// 亮色主题的窗口默认背景，取 `web/src/styles/tokens.css` 的 `--bg-0`（#f4f5f7）。
const BACKGROUND_LIGHT: Color = Color(0xf4, 0xf5, 0xf7, 0xff);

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
            // 隐藏窗口里 rAF 与定时器会被冻结，前端不能靠 rAF 判断首帧；
            // 显示改由前端主体框架挂载完成后的 `startup:mark` 事件驱动
            .on_page_load(|_webview, payload| {
                let event = payload.event();
                tracing::info!(
                    event = ?event,
                    elapsed_ms = startup::elapsed_ms(),
                    url = %payload.url(),
                    "页面加载"
                );
                if matches!(event, PageLoadEvent::Finished) {
                    startup::mark("page_finished");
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

/// 按有效主题设置窗口与 WebView 的默认背景，保证显示前底色就与界面一致。
///
/// `dark` 为真取暗色 `--bg-0`，否则取亮色 `--bg-0`；失败只记 warn，不阻断启动。
pub fn apply_theme_background(window: &WebviewWindow, dark: bool) {
    if let Err(error) = window.set_background_color(Some(background_color(dark))) {
        tracing::warn!(%error, "设置窗口背景色失败");
    }
}

/// 前端主体框架就绪后的显示入口。
///
/// `dark` 来自前端有效主题；先按主题设置背景再显示，窗口出现的第一帧即为界面本身。
pub fn reveal_after_shell_ready(app: &AppHandle, dark: Option<bool>) {
    let window = match app.get_webview_window(MAIN_WINDOW_LABEL) {
        Some(window) => window,
        None => {
            tracing::warn!("前端主体框架就绪时找不到主窗口");
            return;
        }
    };
    if let Some(dark) = dark {
        apply_theme_background(&window, dark);
    }
    if let Err(error) = window.show() {
        tracing::error!(%error, "主体框架就绪后显示窗口失败");
        return;
    }
    startup::mark("window_shown");
}

/// 主题到窗口默认背景的映射；色值与 `tokens.css` 的 `--bg-0` 同源。
fn background_color(dark: bool) -> Color {
    if dark {
        BACKGROUND_DARK
    } else {
        BACKGROUND_LIGHT
    }
}

/// 兜底显示：正常情况下窗口在前端主体框架就绪后已显示；若 3s 后仍不可见，
/// 说明就绪事件没到达（资源缺失、WebView 异常），由宿主强制显示并记 warn。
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
        return;
    }
    startup::mark("failsafe_shown");
}
