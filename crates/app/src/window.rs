//! 主窗口创建与显示时机。
//!
//! Ref: TASK-0004 / DD-0001 4.2.2「窗口、菜单与平台能力」、ARCH-0001 4.3
//!
//! 窗口默认值固定：1280×800、主屏居中、不记忆几何（FR-017）。创建时 `visible = false`，
//! 前端首帧渲染完成后再显示，避免白屏；同时留一个定时兜底，防止前端异常时窗口永不出现。
//! WebView 用户数据目录指向 `<数据目录>/webview/`，使不同数据目录的实例互不锁死。

use std::time::Duration;

use lithterm_core::{AppError, ErrorCode};
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::ipc::dialog::{confirm_height, ConfirmRequest};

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
/// 确认子窗口标题
const CONFIRM_TITLE: &str = "LithTerm";
/// 确认子窗口宽度（DD-0001 4.3.1）
pub const CONFIRM_WIDTH: f64 = 380.0;
/// 确认子窗口低档高度
pub const CONFIRM_HEIGHT_SHORT: f64 = 160.0;
/// 确认子窗口高档高度
pub const CONFIRM_HEIGHT_TALL: f64 = 240.0;
/// 确认子窗口加载的页面地址，前端按该哈希只渲染确认内容
const CONFIRM_URL: &str = "index.html#/dialog-confirm";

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

/// 创建确认子窗口：无边框、置顶、不进任务栏，居中于父窗口。
/// 三平台都设置 `parent`（Windows 为 owner，macOS 为子窗口，Linux 为 transient），
/// 保证子窗口恒在父窗口之上；父窗口的交互阻塞由前端透明遮罩实现（DD-0001 4.3.1）。
pub fn create_confirm_window(app: &AppHandle, request: &ConfirmRequest) -> Result<(), AppError> {
    let parent = app.get_webview_window(&request.parent_label);
    let Some(parent) = parent else {
        let detail = format!("确认子窗口的父窗口不存在：{}", request.parent_label);
        return Err(AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail));
    };
    let height = confirm_height(&request.payload.message);
    let url = WebviewUrl::App(CONFIRM_URL.into());
    let builder = WebviewWindowBuilder::new(app, request.payload.request_id.clone(), url)
        .title(CONFIRM_TITLE)
        .inner_size(CONFIRM_WIDTH, height)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .on_page_load(show_when_loaded);
    let builder = match (parent.outer_position(), parent.outer_size()) {
        (Ok(position), Ok(size)) => {
            let x = f64::from(position.x) + (f64::from(size.width) - CONFIRM_WIDTH) / 2.0;
            let y = f64::from(position.y) + (f64::from(size.height) - height) / 2.0;
            builder.position(x, y)
        }
        _ => builder,
    };
    let builder = match builder.parent(&parent) {
        Ok(builder) => builder,
        Err(error) => {
            let detail = format!("确认子窗口设置父窗口失败：{error}");
            return Err(AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail));
        }
    };
    builder.build().map_err(|error| {
        let detail = format!("确认子窗口创建失败：{error}");
        AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail)
    })?;
    Ok(())
}

/// 页面加载完成后显示窗口；隐藏窗口里 rAF 与定时器被冻结，只能由该事件驱动。
fn show_when_loaded(webview: WebviewWindow, payload: PageLoadPayload<'_>) {
    if payload.event() != PageLoadEvent::Finished {
        return;
    }
    if let Err(error) = webview.show() {
        tracing::error!(%error, "确认子窗口页面加载完成后显示失败");
    }
}
