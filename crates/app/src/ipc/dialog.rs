//! 确认对话框子窗口：创建、应答、排队与父窗口销毁清理。
//!
//! Ref: TASK-0007 / DD-0001 4.3.1「确认对话框子窗口」、5.1 API-118、5.2 API-119
//!
//! 确认类对话框由宿主创建为独立操作系统子窗口（无边框、置顶、不进任务栏）；
//! 三平台统一设置 `parent` 保持子窗口在父窗口之上，父窗口的指针交互由页面遮罩阻塞。
//! 同一父窗口同时最多一个确认子窗口，其余请求按到达顺序排队；应答经 `dialog:answer`
//! 定向发回父窗口，子窗口用完即毁；父窗口销毁时连带销毁其子窗口并清空队列。
//!
//! 线程模型：命令在 WebView2 的 UI 线程上同步执行，窗口创建与销毁会嵌套泵消息，
//! 在 Windows 上直接卡死；所有涉及窗口生命周期的动作一律移交独立线程执行。

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

use lithterm_core::{AppError, ErrorCode};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use ts_rs::TS;

use crate::window;

/// `dialog:answer` 事件名，载荷见 [`ConfirmAnswer`]。
pub const DIALOG_ANSWER_EVENT: &str = "dialog:answer";
/// 应答结果：用户点了确认
const RESULT_CONFIRMED: &str = "confirmed";
/// 应答结果：用户取消，或子窗口被直接关闭
const RESULT_CANCELLED: &str = "cancelled";
/// 确认子窗口的标签前缀；窗口标签即请求标识
const DIALOG_LABEL_PREFIX: &str = "confirm-";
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

/// 确认子窗口的文案载荷：子窗口经 `dialog_current` 取回后渲染。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub struct ConfirmPayload {
    /// 请求标识，同时是子窗口的窗口标签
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

/// 宿主内部持有的完整请求：文案载荷加父窗口标识。
#[derive(Debug, Clone)]
pub struct ConfirmRequest {
    /// 文案载荷
    pub payload: ConfirmPayload,
    /// 发起请求的父窗口标签
    pub parent_label: String,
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

/// 开窗登记结果：立即开窗的请求带完整信息，入队的请求只有请求标识。
pub struct Registration {
    /// 请求标识，父窗口用它与 `dialog:answer` 配对
    pub request_id: String,
    /// 立即开窗时的完整请求；入队时为 `None`
    pub to_start: Option<ConfirmRequest>,
}

/// 确认对话框登记表：跨命令共享，互斥锁保护，纯状态不含窗口句柄。
#[derive(Default)]
pub struct DialogRegistry {
    inner: Mutex<RegistryInner>,
}

/// 登记表的内部状态。
#[derive(Default)]
struct RegistryInner {
    /// 活跃请求：子窗口标签（即请求标识）到请求的映射
    active: HashMap<String, ConfirmRequest>,
    /// 父窗口标签到其活跃子窗口标签的映射
    parent_of: HashMap<String, String>,
    /// 各父窗口的排队请求
    queues: HashMap<String, VecDeque<ConfirmPayload>>,
    /// 请求序号，用于生成唯一标识
    next_id: u64,
}

impl DialogRegistry {
    /// 登记一次确认请求：父窗口已有活跃子窗口时入队，否则返回待开窗请求。
    pub fn register(
        &self,
        parent_label: &str,
        title: String,
        message: String,
        confirm_text: String,
        cancel_text: String,
    ) -> Registration {
        let mut inner = self.lock();
        let request_id = format!("{DIALOG_LABEL_PREFIX}{}", inner.next_id);
        inner.next_id += 1;
        let payload = ConfirmPayload {
            request_id: request_id.clone(),
            title,
            message,
            confirm_text,
            cancel_text,
        };
        let has_active = inner.parent_of.contains_key(parent_label);
        if has_active {
            let queue = inner.queues.entry(parent_label.to_owned()).or_default();
            queue.push_back(payload);
            return Registration {
                request_id,
                to_start: None,
            };
        }
        let request = ConfirmRequest {
            payload: payload.clone(),
            parent_label: parent_label.to_owned(),
        };
        inner.active.insert(request_id.clone(), request.clone());
        inner
            .parent_of
            .insert(parent_label.to_owned(), request_id.clone());
        Registration {
            request_id,
            to_start: Some(request),
        }
    }

    /// 按子窗口标签取文案载荷，供 `dialog_current` 回给子窗口。
    pub fn payload_for(&self, dialog_label: &str) -> Option<ConfirmPayload> {
        let inner = self.lock();
        let request = inner.active.get(dialog_label)?;
        Some(request.payload.clone())
    }

    /// 结清请求并返回父窗口标签。调用方必须是持有该请求的子窗口，否则报参数错误。
    pub fn resolve(&self, request_id: &str, caller_label: &str) -> Result<String, AppError> {
        let mut inner = self.lock();
        let not_found = || invalid_argument("确认请求不存在或已应答");
        let request = inner.active.get(request_id).ok_or_else(not_found)?;
        let parent_label = request.parent_label.clone();
        let caller_matches = caller_label == request_id;
        if !caller_matches {
            return Err(invalid_argument("确认应答只能由该子窗口提交"));
        }
        inner.active.remove(request_id);
        let current_label = inner.parent_of.get(&parent_label);
        let is_current = match current_label {
            Some(label) => label == request_id,
            None => false,
        };
        if is_current {
            inner.parent_of.remove(&parent_label);
        }
        Ok(parent_label)
    }

    /// 从父窗口的队列取下一个请求并登记为活跃；无排队请求时返回 `None`。
    pub fn advance(&self, parent_label: &str) -> Option<ConfirmRequest> {
        let mut inner = self.lock();
        let queue = inner.queues.get_mut(parent_label)?;
        let payload = queue.pop_front()?;
        if queue.is_empty() {
            inner.queues.remove(parent_label);
        }
        let request_id = payload.request_id.clone();
        let request = ConfirmRequest {
            payload: payload.clone(),
            parent_label: parent_label.to_owned(),
        };
        inner.active.insert(request_id.clone(), request.clone());
        inner.parent_of.insert(parent_label.to_owned(), request_id);
        Some(request)
    }

    /// 父窗口销毁：清空其队列并摘除其活跃请求，返回待销毁的子窗口标签。
    pub fn drop_parent(&self, parent_label: &str) -> Vec<String> {
        let mut inner = self.lock();
        inner.queues.remove(parent_label);
        let mut orphaned = Vec::new();
        for (label, request) in inner.active.iter() {
            if request.parent_label == parent_label {
                orphaned.push(label.clone());
            }
        }
        for label in &orphaned {
            inner.active.remove(label);
        }
        inner.parent_of.remove(parent_label);
        orphaned
    }

    /// 加锁；锁中毒视为内部不变量被破坏，直接中止。
    fn lock(&self) -> std::sync::MutexGuard<'_, RegistryInner> {
        self.inner.lock().expect("确认登记表互斥锁中毒")
    }
}

/// API-118：创建确认子窗口；父窗口已有未应答子窗口时按到达顺序入队。
///
/// 命令在 WebView2 的 UI 线程上同步执行，窗口创建会嵌套泵消息导致 Windows 卡死，
/// 因此开窗一律落到独立线程，命令只做登记后立即返回（Tauri 官方建窗示例同款模式）。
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
    if let Some(request) = registration.to_start {
        let app_handle = app.clone();
        let parent_for_thread = parent_label.clone();
        std::thread::spawn(move || {
            run_start_pending(&app_handle, &parent_for_thread, Some(request));
        });
    }
    Ok(registration.request_id)
}

/// API-119 的提交端：子窗口把用户应答交给宿主，宿主定向发回父窗口并推进队列。
///
/// 销毁子窗口发生在子窗口自己的 IPC 回调内，回发与销毁都必须离开 UI 线程再执行。
#[tauri::command]
pub fn dialog_answer(
    app: AppHandle,
    caller: WebviewWindow,
    registry: State<'_, DialogRegistry>,
    request_id: String,
    confirmed: bool,
) -> Result<(), AppError> {
    let caller_label = caller.label().to_owned();
    let parent_label = registry.resolve(&request_id, &caller_label)?;
    let result = if confirmed {
        RESULT_CONFIRMED
    } else {
        RESULT_CANCELLED
    };
    let app_handle = app.clone();
    std::thread::spawn(move || {
        emit_result(&app_handle, &parent_label, &request_id, result);
        destroy_dialog(&app_handle, &request_id);
        run_start_pending(&app_handle, &parent_label, None);
    });
    Ok(())
}

/// 子窗口在加载后取回自己的文案载荷；非确认子窗口调用时报参数错误。
#[tauri::command]
pub fn dialog_current(
    caller: WebviewWindow,
    registry: State<'_, DialogRegistry>,
) -> Result<ConfirmPayload, AppError> {
    let caller_label = caller.label().to_owned();
    registry
        .payload_for(&caller_label)
        .ok_or_else(|| invalid_argument("调用方不是确认子窗口"))
}

/// 窗口销毁钩子：确认子窗口未应答时按取消结清；父窗口销毁时连带清理其子窗口。
///
/// 该钩子在事件循环线程上触发，回发、开窗与销毁全部移交独立线程执行。
pub fn on_window_destroyed(app: &AppHandle, label: &str) {
    let registry = app.state::<DialogRegistry>();
    let is_dialog = label.starts_with(DIALOG_LABEL_PREFIX);
    if is_dialog {
        let outcome = registry.resolve(label, label);
        if let Ok(parent_label) = outcome {
            let app_handle = app.clone();
            let label_owned = label.to_owned();
            std::thread::spawn(move || {
                emit_result(&app_handle, &parent_label, &label_owned, RESULT_CANCELLED);
                run_start_pending(&app_handle, &parent_label, None);
            });
        }
        return;
    }
    let labels = registry.drop_parent(label);
    if labels.is_empty() {
        return;
    }
    let app_handle = app.clone();
    std::thread::spawn(move || {
        for dialog_label in &labels {
            destroy_dialog(&app_handle, dialog_label);
        }
    });
}

/// 在当前线程上推进队列：取下一个请求并开窗，创建失败按取消结清后继续。
/// 应答与销毁路径各带一个待开窗请求；钩子路径传 `None` 只看队列。
fn run_start_pending(app: &AppHandle, parent_label: &str, first: Option<ConfirmRequest>) {
    let registry = app.state::<DialogRegistry>();
    let pending = match first {
        Some(request) => Some(request),
        None => registry.advance(parent_label),
    };
    let started = start_pending(app, &registry, parent_label, pending);
    if let Err(error) = started {
        tracing::warn!(%error, "确认子窗口队列推进失败");
    }
}

/// 依次尝试开窗；创建失败时结清该请求并向后推进队列，直到开窗成功或队列耗尽。
fn start_pending(
    app: &AppHandle,
    registry: &DialogRegistry,
    parent_label: &str,
    first: Option<ConfirmRequest>,
) -> Result<(), AppError> {
    let mut pending = first;
    while let Some(request) = pending {
        match window::create_confirm_window(app, &request) {
            Ok(()) => {
                return Ok(());
            }
            Err(error) => {
                let request_id = request.payload.request_id.clone();
                tracing::error!(%error, request_id = %request_id, "确认子窗口创建失败");
                registry.resolve(&request_id, &request_id)?;
                emit_result(app, parent_label, &request_id, RESULT_CANCELLED);
                pending = registry.advance(parent_label);
            }
        }
    }
    Ok(())
}

/// 把应答结果定向发回父窗口；发送失败只记日志，不阻断子窗口销毁。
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

/// 销毁确认子窗口；窗口不存在视为已销毁。
fn destroy_dialog(app: &AppHandle, dialog_label: &str) {
    let dialog = app.get_webview_window(dialog_label);
    let Some(dialog) = dialog else {
        return;
    };
    let outcome = dialog.destroy();
    if let Err(error) = outcome {
        tracing::warn!(%error, "确认子窗口销毁失败");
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

/// 确认子窗口高度：正文估出三行及以上用高档，其余用低档（DD-0001 4.3.1）。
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
    fn visual_lines_counts_wrapped_cjk_text() {
        let wrapped = "确".repeat(LINE_WIDTH_CHARS);
        assert_eq!(visual_lines(&wrapped), 2);
        assert_eq!(visual_lines("短文本"), MIN_VISUAL_LINES);
        assert_eq!(visual_lines(""), MIN_VISUAL_LINES);
    }

    #[test]
    fn visual_lines_counts_each_physical_line() {
        let two_lines = "a\nb";
        assert_eq!(visual_lines(two_lines), 2);
    }

    #[test]
    fn confirm_height_switches_tiers() {
        let short = "确认要删除吗？";
        let tall = "确".repeat(LINE_WIDTH_CHARS * TALL_LINES);
        assert_eq!(confirm_height(short), window::CONFIRM_HEIGHT_SHORT);
        assert_eq!(confirm_height(&tall), window::CONFIRM_HEIGHT_TALL);
    }

    #[test]
    fn register_starts_first_request_and_queues_the_rest() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let request = first.to_start.expect("首个请求应立即开窗");
        assert_eq!(request.parent_label, "main");
        assert_eq!(first.request_id, request.payload.request_id);

        let second = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        assert!(second.to_start.is_none());
        assert_ne!(second.request_id, first.request_id);
    }

    #[test]
    fn resolve_validates_caller_and_returns_parent() {
        let registry = DialogRegistry::default();
        let registration =
            registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let wrong_caller = registry.resolve(&registration.request_id, "other");
        assert!(wrong_caller.is_err());

        let parent = registry.resolve(&registration.request_id, &registration.request_id);
        assert_eq!(parent.expect("应结清请求"), "main");

        let repeated = registry.resolve(&registration.request_id, &registration.request_id);
        assert!(repeated.is_err());
    }

    #[test]
    fn advance_frees_parent_and_moves_queue() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let queued = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        assert!(queued.to_start.is_none());

        let parent = registry.resolve(&first.request_id, &first.request_id).ok();
        assert_eq!(parent, Some("main".to_owned()));

        let next = registry.advance("main").expect("队列应弹出下一个请求");
        assert_eq!(next.payload.request_id, queued.request_id);
        assert!(registry.advance("main").is_none());
    }

    #[test]
    fn drop_parent_clears_queue_and_active_requests() {
        let registry = DialogRegistry::default();
        let first = registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        registry.register("main", "t".into(), "m".into(), "y".into(), "n".into());
        let labels = registry.drop_parent("main");
        assert_eq!(labels, vec![first.request_id.clone()]);
        assert!(registry.payload_for(&first.request_id).is_none());
        assert!(registry.advance("main").is_none());
    }
}
