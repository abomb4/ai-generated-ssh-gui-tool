//! 确认对话框子窗口：常驻窗口的唤起、应答、排队与销毁清理。
//!
//! Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」、5.1 API-118 至 API-121、5.2 API-119 与 API-122
//!
//! 对话框窗口是启动后预建的常驻隐藏窗口（无边框、置顶、不进任务栏、标题区可拖动），
//! 每次确认只做「唤起 + 显示」，应答后隐藏不销毁，避免每次新建 WebView2 渲染进程的秒级延迟；
//! 窗口被用户关闭时按取消结清当前请求，下一次请求自动重建。
//! 三平台统一设置 `parent` 保持子窗口在父窗口之上，父窗口的指针交互由页面遮罩阻塞。
//!
//! 线程模型：命令在 WebView2 的 UI 线程上同步执行，窗口创建与销毁会嵌套泵消息，
//! 在 Windows 上直接卡死；所有涉及窗口生命周期的动作一律移交独立线程执行，
//! 命令与钩子只做登记表状态操作后立即返回。

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

use lithterm_core::{AppError, ErrorCode};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use ts_rs::TS;

use crate::window;

/// 对话框窗口标签，能力文件的 `windows` 字段以 `confirm-*` 覆盖
pub const DIALOG_WINDOW_LABEL: &str = "confirm-dialog";
/// `dialog:answer` 事件名，载荷见 [`ConfirmAnswer`]
pub const DIALOG_ANSWER_EVENT: &str = "dialog:answer";
/// `dialog:show` 事件名，宿主唤起对话框窗口取载荷渲染
pub const DIALOG_SHOW_EVENT: &str = "dialog:show";
/// 应答结果：用户点了确认
const RESULT_CONFIRMED: &str = "confirmed";
/// 应答结果：用户取消，或对话框窗口被直接关闭
const RESULT_CANCELLED: &str = "cancelled";
/// 正文高档高度阈值：估出的可视行数达到该值用高档高度
const TALL_LINES: usize = 3;
/// 每个可视行的估算宽度，CJK 字符按两个窄字符宽计
const LINE_WIDTH_CHARS: usize = 34;
/// 窄字符的估算宽度
const NARROW_CHAR_WIDTH: usize = 1;
/// 宽字符（CJK 等）的估算宽度
const WIDE_CHAR_WIDTH: usize = 2;
/// 宽字符判定下限：码点不低于该值按宽字符计
const WIDE_CHAR_MIN: u32 = 0x2E80;
/// 单行正文也至少算一行
const MIN_VISUAL_LINES: usize = 1;

/// 确认对话框的文案载荷：对话框窗口经 `dialog_current` 取回后渲染。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub struct ConfirmPayload {
    /// 请求标识，与 `dialog:answer` 的 `request_id` 配对
    pub request_id: String,
    /// 标题
    pub title: String,
    /// 正文
    pub message: String,
    /// 确认按钮文案
    pub confirm_text: String,
    /// 取消按钮文案
    pub cancel_text: String,
}

/// `dialog:answer` 事件载荷：定向发给发起请求的父窗口。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub struct ConfirmAnswer {
    /// 对应请求的标识
    pub request_id: String,
    /// `confirmed` 或 `cancelled`
    pub result: String,
}

/// 开窗登记结果：常驻窗口空闲时立即唤起，占用中则入队。
pub struct Registration {
    /// 请求标识，父窗口用它与 `dialog:answer` 配对
    pub request_id: String,
    /// 是否已登记为当前服务请求（真值时宿主唤起对话框窗口）
    pub started: bool,
}

/// 确认对话框登记表：跨命令共享，互斥锁保护，纯状态不含窗口句柄。
#[derive(Default)]
pub struct DialogRegistry {
    inner: Mutex<RegistryInner>,
}

/// 登记表的内部状态。
struct RegistryInner {
    /// 活跃请求：请求标识到父窗口标签的映射
    active: HashMap<String, String>,
    /// 各父窗口的排队请求
    queues: HashMap<String, VecDeque<ConfirmPayload>>,
    /// 对话框窗口当前服务的载荷；`None` 表示窗口空闲
    serving: Option<ConfirmPayload>,
    /// 请求序号，用于生成唯一标识
    next_id: u64,
}

impl Default for RegistryInner {
    fn default() -> Self {
        Self {
            active: HashMap::new(),
            queues: HashMap::new(),
            serving: None,
            next_id: START_ID,
        }
    }
}

/// 请求序号起点
const START_ID: u64 = 0;

impl DialogRegistry {
    /// 登记一次确认请求：对话框窗口被占用时入队，否则登记为当前服务请求。
    pub fn register(
        &self,
        parent_label: &str,
        title: String,
        message: String,
        confirm_text: String,
        cancel_text: String,
    ) -> Registration {
        let mut inner = self.lock();
        let request_id = format!("{DIALOG_WINDOW_LABEL}-{}", inner.next_id);
        inner.next_id += 1;
        let payload = ConfirmPayload {
            request_id: request_id.clone(),
            title,
            message,
            confirm_text,
            cancel_text,
        };
        if inner.serving.is_some() {
            let queue = inner.queues.entry(parent_label.to_owned()).or_default();
            queue.push_back(payload);
            return Registration {
                request_id,
                started: false,
            };
        }
        inner
            .active
            .insert(request_id.clone(), parent_label.to_owned());
        inner.serving = Some(payload);
        Registration {
            request_id,
            started: true,
        }
    }

    /// 对话框窗口当前应显示的载荷；窗口空闲时返回 `None`。
    pub fn payload_for(&self) -> Option<ConfirmPayload> {
        let inner = self.lock();
        inner.serving.clone()
    }

    /// 结清用户提交的应答请求并返回父窗口标签；请求不存在或非当前服务请求时报参数错误。
    pub fn submit(&self, request_id: &str) -> Result<String, AppError> {
        let mut inner = self.lock();
        let not_found = || invalid_argument("确认请求不存在或已应答");
        let parent_label = inner.active.get(request_id).ok_or_else(not_found)?.clone();
        let is_serving = match &inner.serving {
            Some(payload) => payload.request_id == request_id,
            None => false,
        };
        if !is_serving {
            return Err(invalid_argument("确认请求不是对话框窗口的当前服务请求"));
        }
        inner.active.remove(request_id);
        inner.serving = None;
        Ok(parent_label)
    }

    /// 对话框窗口被销毁时取走服务中的请求，返回其标识与父窗口标签。
    pub fn take_serving(&self) -> Option<(String, String)> {
        let mut inner = self.lock();
        let payload = inner.serving.take()?;
        let parent_label = inner.active.remove(&payload.request_id)?;
        Some((payload.request_id, parent_label))
    }

    /// 从父窗口的队列取下一个请求并登记为当前服务；无排队请求时返回 `false`。
    pub fn advance(&self, parent_label: &str) -> bool {
        let mut inner = self.lock();
        let queue = match inner.queues.get_mut(parent_label) {
            Some(queue) => queue,
            None => return false,
        };
        let payload = match queue.pop_front() {
            Some(payload) => payload,
            None => {
                inner.queues.remove(parent_label);
                return false;
            }
        };
        let request_id = payload.request_id.clone();
        inner.active.insert(request_id, parent_label.to_owned());
        inner.serving = Some(payload);
        let queue = inner.queues.get_mut(parent_label);
        let is_empty = queue.is_none_or(|queue| queue.is_empty());
        if is_empty {
            inner.queues.remove(parent_label);
        }
        true
    }

    /// 父窗口销毁：清空其队列；服务中的请求属于该父窗口时一并结清（不回发应答）。
    pub fn drop_parent(&self, parent_label: &str) {
        let mut inner = self.lock();
        inner.queues.remove(parent_label);
        let is_owned = match &inner.serving {
            Some(payload) => inner
                .active
                .get(&payload.request_id)
                .is_some_and(|owner| owner == parent_label),
            None => false,
        };
        if is_owned {
            let payload = inner.serving.take();
            if let Some(payload) = payload {
                inner.active.remove(&payload.request_id);
            }
        }
    }

    /// 创建失败时结清当前服务请求，返回父窗口标签供回发取消应答。
    fn cancel_current(&self, request_id: &str) -> Option<String> {
        let mut inner = self.lock();
        let is_serving = match &inner.serving {
            Some(payload) => payload.request_id == request_id,
            None => false,
        };
        if !is_serving {
            return None;
        }
        inner.serving = None;
        inner.active.remove(request_id)
    }

    /// 加锁；锁中毒视为内部不变量被破坏，直接中止。
    fn lock(&self) -> std::sync::MutexGuard<'_, RegistryInner> {
        self.inner.lock().expect("确认登记表互斥锁中毒")
    }
}

/// API-118：登记确认请求；常驻对话框窗口空闲时立即唤起，占用中按到达顺序入队。
#[tauri::command]
pub fn dialog_open(
    app: AppHandle,
    parent: WebviewWindow,
    registry: State<'_, DialogRegistry>,
    title: String,
    message: String,
    confirm_text: String,
    cancel_text: String,
) -> Result<String, AppError> {
    let parent_label = parent.label().to_owned();
    let registration = registry.register(&parent_label, title, message, confirm_text, cancel_text);
    if registration.started {
        let app_handle = app.clone();
        let parent_for_thread = parent_label;
        std::thread::spawn(move || {
            run_start_pending(&app_handle, &parent_for_thread, true);
        });
    }
    Ok(registration.request_id)
}

/// API-120：对话框窗口取回当前服务载荷；窗口空闲时返回 `None`。
#[tauri::command]
pub fn dialog_current(
    registry: State<'_, DialogRegistry>,
) -> Result<Option<ConfirmPayload>, AppError> {
    Ok(registry.payload_for())
}

/// API-121：对话框窗口载荷就绪，宿主显示窗口并聚焦。
/// 启动时的空闲预建窗口也会调本命令，服务载荷为空时按空操作忽略。
#[tauri::command]
pub fn dialog_ready(
    caller: WebviewWindow,
    registry: State<'_, DialogRegistry>,
) -> Result<(), AppError> {
    if caller.label() != DIALOG_WINDOW_LABEL {
        return Err(invalid_argument("对话框就绪信号只能由确认子窗口提交"));
    }
    if registry.payload_for().is_none() {
        return Ok(());
    }
    if let Err(error) = caller.show() {
        tracing::warn!(%error, "确认对话框窗口显示失败");
    }
    if let Err(error) = caller.set_focus() {
        tracing::warn!(%error, "确认对话框窗口聚焦失败");
    }
    Ok(())
}

/// API-119 的提交端：对话框窗口把用户应答交给宿主，宿主回发父窗口并推进队列。
/// 回发与隐藏都在独立线程执行，避免在子窗口自己的 IPC 回调内操作窗口。
#[tauri::command]
pub fn dialog_answer(
    app: AppHandle,
    caller: WebviewWindow,
    registry: State<'_, DialogRegistry>,
    request_id: String,
    confirmed: bool,
) -> Result<(), AppError> {
    if caller.label() != DIALOG_WINDOW_LABEL {
        return Err(invalid_argument("确认应答只能由确认子窗口提交"));
    }
    let parent_label = registry.submit(&request_id)?;
    let result = if confirmed {
        RESULT_CONFIRMED
    } else {
        RESULT_CANCELLED
    };
    let app_handle = app.clone();
    std::thread::spawn(move || {
        emit_result(&app_handle, &parent_label, &request_id, result);
        hide_dialog_window(&app_handle);
        run_start_pending(&app_handle, &parent_label, false);
    });
    Ok(())
}

/// 窗口销毁钩子：对话框窗口被关闭时按取消结清并推进队列；父窗口销毁时清空其请求。
pub fn on_window_destroyed(app: &AppHandle, label: &str) {
    let registry = app.state::<DialogRegistry>();
    if label == DIALOG_WINDOW_LABEL {
        let cancelled = registry.take_serving();
        if let Some((request_id, parent_label)) = cancelled {
            let app_handle = app.clone();
            std::thread::spawn(move || {
                emit_result(&app_handle, &parent_label, &request_id, RESULT_CANCELLED);
                run_start_pending(&app_handle, &parent_label, false);
            });
        }
        return;
    }
    registry.drop_parent(label);
}

/// 在独立线程上推进服务流程：确保窗口存在、按载荷调整尺寸与位置、唤起页面取载荷。
/// 创建失败时按取消结清当前请求并继续推进队列，直到唤起成功或队列耗尽。
fn run_start_pending(app: &AppHandle, parent_label: &str, mut started: bool) {
    loop {
        if !started {
            let advanced = {
                let registry = app.state::<DialogRegistry>();
                registry.advance(parent_label)
            };
            if !advanced {
                return;
            }
        }
        let registry = app.state::<DialogRegistry>();
        let Some(payload) = registry.payload_for() else {
            return;
        };
        match window::ensure_dialog_window(app) {
            Ok(dialog) => {
                prepare_dialog_window(app, &dialog, parent_label, &payload);
                let delivered = app.emit_to(DIALOG_WINDOW_LABEL, DIALOG_SHOW_EVENT, ());
                if let Err(error) = delivered {
                    tracing::warn!(%error, "确认对话框唤起事件发送失败");
                }
                return;
            }
            Err(error) => {
                tracing::error!(%error, "确认对话框窗口创建失败");
                if let Some(parent) = registry.cancel_current(&payload.request_id) {
                    emit_result(app, &parent, &payload.request_id, RESULT_CANCELLED);
                }
                started = false;
            }
        }
    }
}

/// 按载荷调整对话框窗口的高度与位置：高度按正文行数取档，位置以父窗口为中心居中。
fn prepare_dialog_window(
    app: &AppHandle,
    dialog: &WebviewWindow,
    parent_label: &str,
    payload: &ConfirmPayload,
) {
    let height = confirm_height(&payload.message);
    let size = tauri::LogicalSize::new(window::CONFIRM_WIDTH, height);
    if let Err(error) = dialog.set_size(size) {
        tracing::warn!(%error, "确认对话框窗口尺寸调整失败");
    }
    let Some(parent) = app.get_webview_window(parent_label) else {
        return;
    };
    let parent_position = parent.outer_position();
    let parent_size = parent.outer_size();
    let dialog_size = dialog.outer_size();
    let (position, parent_size, dialog_size) = match (parent_position, parent_size, dialog_size) {
        (Ok(position), Ok(parent_size), Ok(dialog_size)) => (position, parent_size, dialog_size),
        _ => return,
    };
    let x =
        f64::from(position.x) + (f64::from(parent_size.width) - f64::from(dialog_size.width)) / 2.0;
    let y = f64::from(position.y)
        + (f64::from(parent_size.height) - f64::from(dialog_size.height)) / 2.0;
    if let Err(error) = dialog.set_position(tauri::PhysicalPosition::new(x, y)) {
        tracing::warn!(%error, "确认对话框窗口位置调整失败");
    }
}

/// 隐藏对话框窗口（不销毁）；窗口不存在视为已隐藏。
fn hide_dialog_window(app: &AppHandle) {
    if let Some(dialog) = app.get_webview_window(DIALOG_WINDOW_LABEL) {
        if let Err(error) = dialog.hide() {
            tracing::warn!(%error, "确认对话框窗口隐藏失败");
        }
    }
}

/// 把应答结果定向发回父窗口；发送失败只记日志，不阻断后续流程。
fn emit_result(app: &AppHandle, parent_label: &str, request_id: &str, result: &str) {
    let answer = ConfirmAnswer {
        request_id: request_id.to_owned(),
        result: result.to_owned(),
    };
    let delivered = app.emit_to(parent_label, DIALOG_ANSWER_EVENT, answer);
    if let Err(error) = delivered {
        tracing::warn!(%error, "确认应答回发父窗口失败");
    }
}

/// 命令参数错误。
fn invalid_argument(detail: &str) -> AppError {
    AppError::new(ErrorCode::IpcInvalidArgument).with_detail(detail.to_owned())
}

/// 估算正文的可视行数：按字符宽度折行，CJK 字符按两个窄字符宽计。
fn visual_lines(message: &str) -> usize {
    let mut total = 0;
    for line in message.lines() {
        let width = line_width(line);
        let mut lines = width / LINE_WIDTH_CHARS;
        let has_remainder = !width.is_multiple_of(LINE_WIDTH_CHARS);
        if has_remainder {
            lines += NARROW_CHAR_WIDTH;
        }
        total += lines.max(MIN_VISUAL_LINES);
    }
    total.max(MIN_VISUAL_LINES)
}

/// 一行文本的估算宽度。
fn line_width(line: &str) -> usize {
    let mut width = 0;
    for ch in line.chars() {
        let is_wide = (ch as u32) >= WIDE_CHAR_MIN;
        if is_wide {
            width += WIDE_CHAR_WIDTH;
        } else {
            width += NARROW_CHAR_WIDTH;
        }
    }
    width
}

/// 确认对话框高度：正文估出三行及以上用高档，其余用低档（DD-0001 4.3.1）。
pub fn confirm_height(message: &str) -> f64 {
    let lines = visual_lines(message);
    let is_tall = lines >= TALL_LINES;
    if is_tall {
        window::CONFIRM_HEIGHT_TALL
    } else {
        window::CONFIRM_HEIGHT_SHORT
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn register_starts_first_and_queues_second() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        assert!(first.started);
        let second = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        assert!(!second.started);
        let serving = registry.payload_for().expect("首请求应成为服务载荷");
        assert_eq!(serving.request_id, first.request_id);
    }

    #[test]
    fn submit_clears_serving_and_returns_parent() {
        let registry = DialogRegistry::default();
        let registration =
            registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let parent = registry
            .submit(&registration.request_id)
            .expect("应结清请求");
        assert_eq!(parent, "main");
        assert!(registry.payload_for().is_none());
        assert!(registry.submit(&registration.request_id).is_err());
    }

    #[test]
    fn advance_pops_queue_and_sets_serving() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let second = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        assert!(registry.submit(&first.request_id).is_ok());
        assert!(registry.advance("main"), "队列应弹出下一个请求");
        let serving = registry.payload_for().expect("队列请求应成为服务载荷");
        assert_eq!(serving.request_id, second.request_id);
        assert!(!registry.advance("main"));
    }

    #[test]
    fn take_serving_returns_request_and_parent() {
        let registry = DialogRegistry::default();
        let registration =
            registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let taken = registry.take_serving().expect("服务请求应被取走");
        assert_eq!(taken.0, registration.request_id);
        assert_eq!(taken.1, "main");
        assert!(registry.payload_for().is_none());
        assert!(registry.take_serving().is_none());
    }

    #[test]
    fn drop_parent_clears_queue_and_owned_serving() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        registry.drop_parent("main");
        assert!(registry.payload_for().is_none());
        assert!(registry.submit(&first.request_id).is_err());
        assert!(!registry.advance("main"));
    }

    #[test]
    fn drop_parent_keeps_serving_of_other_parent() {
        let registry = DialogRegistry::default();
        let registration =
            registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        registry.drop_parent("other");
        let serving = registry.payload_for().expect("其它父窗口的请求应保留");
        assert_eq!(serving.request_id, registration.request_id);
    }

    #[test]
    fn visual_lines_counts_wrapped_cjk_text() {
        let wrapped = "确".repeat(LINE_WIDTH_CHARS);
        assert_eq!(visual_lines(&wrapped), 2);
        assert_eq!(visual_lines("短文本"), MIN_VISUAL_LINES);
        assert_eq!(visual_lines(""), MIN_VISUAL_LINES);
    }

    #[test]
    fn confirm_height_switches_tiers() {
        let short = "短文本";
        assert_eq!(confirm_height(short), window::CONFIRM_HEIGHT_SHORT);
        let tall = "确".repeat(LINE_WIDTH_CHARS * TALL_LINES);
        assert_eq!(confirm_height(&tall), window::CONFIRM_HEIGHT_TALL);
    }
}
