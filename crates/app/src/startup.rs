//! 启动阶段计时：所有打点日志都带「自进程入口以来的毫秒数」。
//!
//! Ref: TASK-0015 / NFR-001、DD-0001 4.2.1「启动与退出」
//!
//! 阶段名是日志分析用的稳定契约，改名要同步交接记录。前端经 `startup:mark` 事件上报
//! 关键点，宿主统一写入同一份日志，便于把进程启动、WebView2 就绪、页面加载、窗口显示
//! 与前端主体框架就绪放进同一条时间线。

use std::sync::OnceLock;
use std::time::Instant;

use serde::Deserialize;

/// 前端上报启动打点时使用的事件名，与 `web/src/startup.ts` 的常量一致。
pub const FRONTEND_MARK_EVENT: &str = "startup:mark";

/// 前端主体框架挂载完成的阶段名；宿主收到后显示主窗口。
pub const SHELL_READY_STAGE: &str = "shell_ready";

/// 启动基准；由 `run` 入口写入一次。
static ORIGIN: OnceLock<Instant> = OnceLock::new();

/// 前端上报的启动阶段载荷。
#[derive(Debug, Deserialize)]
pub(crate) struct FrontendMark {
    /// 阶段名，例如 `module_start`
    pub(crate) stage: String,
    /// 前端 `performance.now()` 的毫秒值，基准是页面导航开始
    pub(crate) js_ms: f64,
    /// 有效主题是否为暗色；只有 `shell_ready` 会带
    pub(crate) dark: Option<bool>,
}

/// 记录启动基准时刻；重复调用只保留第一次。
pub fn mark_origin() {
    let _ = ORIGIN.set(Instant::now());
}

/// 自启动基准以来的毫秒数；基准未写入时返回 0。
#[must_use]
pub fn elapsed_ms() -> u64 {
    let origin = match ORIGIN.get() {
        Some(origin) => origin,
        None => return 0,
    };
    let elapsed = origin.elapsed().as_millis();
    u64::try_from(elapsed).unwrap_or(u64::MAX)
}

/// 记录一条宿主侧启动打点。
///
/// `phase` 是阶段名，取稳定短字符串；日志系统就绪前的调用会丢失，因此只在
/// `diag::init` 成功之后打点。
pub fn mark(phase: &str) {
    tracing::info!(phase, elapsed_ms = elapsed_ms(), "启动打点");
}

/// 记录前端经 `startup:mark` 事件上报的启动打点，并返回解析结果供调用方判断阶段。
///
/// `payload` 是前端 JSON 文本，必须含 `stage` 与 `js_ms`；解析失败只记 warn，
/// 不影响界面。日志同时带宿主侧毫秒数，用于与前端的 `js_ms` 对齐时间线。
pub(crate) fn frontend_mark(payload: &str) -> Option<FrontendMark> {
    let mark = match parse_frontend_mark(payload) {
        Ok(mark) => mark,
        Err(error) => {
            tracing::warn!(%error, "前端启动打点解析失败");
            return None;
        }
    };
    tracing::info!(
        stage = %mark.stage,
        js_ms = mark.js_ms,
        dark = ?mark.dark,
        elapsed_ms = elapsed_ms(),
        "启动打点（前端）"
    );
    Some(mark)
}

/// 解析前端上报的启动打点；字段缺失或类型不符都视为无效。
fn parse_frontend_mark(payload: &str) -> Result<FrontendMark, serde_json::Error> {
    serde_json::from_str(payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_parse_stage_and_js_ms_when_payload_is_valid() {
        let mark = parse_frontend_mark(r#"{"stage":"module_start","js_ms":12.5}"#)
            .expect("合法载荷必须解析成功");

        assert_eq!(mark.stage, "module_start");
        assert!((mark.js_ms - 12.5).abs() < f64::EPSILON);
        assert_eq!(mark.dark, None);
    }

    #[test]
    fn should_parse_dark_when_shell_ready_reports_it() {
        let mark = parse_frontend_mark(r#"{"stage":"shell_ready","js_ms":12.5,"dark":false}"#)
            .expect("带主题的载荷必须解析成功");

        assert_eq!(mark.stage, "shell_ready");
        assert_eq!(mark.dark, Some(false));
    }

    #[test]
    fn should_fail_when_payload_is_not_json() {
        assert!(parse_frontend_mark("module_start").is_err());
    }

    #[test]
    fn should_fail_when_stage_is_missing() {
        assert!(parse_frontend_mark(r#"{"js_ms":12.5}"#).is_err());
    }
}
