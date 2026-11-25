//! 会话快照与隧道状态（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-018、DD-0001 3.1「领域模型」的 `SessionInfo` 与 `TunnelState`、TP-019/TP-020
//!
//! 会话快照不落盘，是宿主与界面之间唯一的会话真相。`state` 不存字段，由相位推导。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::AppError;

use super::phase::{SessionExit, SessionPhase, SessionUiState, Transition};

/// 单条隧道规则的运行状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum TunnelStatus {
    /// 待绑定
    Pending,
    /// 已绑定
    Active,
    /// 绑定失败
    Failed,
    /// 已释放
    Released,
}

/// 隧道规则状态。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct TunnelState {
    /// 规则标识
    pub rule_id: String,
    /// 状态
    pub status: TunnelStatus,
    /// 实际绑定地址；仅 `active` 时有值
    pub bound_addr: Option<String>,
    /// 失败原因
    pub error: Option<AppError>,
}

/// 会话快照。
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SessionInfo {
    /// 运行时标识，形如 `s-0001`
    pub id: String,
    /// 来源连接标识
    pub conn_id: String,
    /// 标签标题
    pub title: String,
    /// 相位
    pub phase: SessionPhase,
    /// 结束类型；只在 `closed` 与 `failed` 时有值
    pub exit: Option<SessionExit>,
    /// 本次相位进入时间，UTC 毫秒
    #[ts(type = "number")]
    pub since: i64,
    /// 失败原因
    pub error: Option<AppError>,
    /// 本次连接启用的已废弃算法；空数组表示全部推荐
    pub algo_risk: Vec<String>,
    /// 连续静默达到阈值；收到任意入站数据或探针应答即转假
    pub suspect: bool,
    /// 已绑定的隧道规则
    pub tunnels: Vec<TunnelState>,
    /// 往返时延，毫秒
    pub rtt_ms: Option<u32>,
    /// 当前编码
    pub encoding: String,
    /// 列数，不小于 1
    pub cols: u16,
    /// 行数，不小于 1
    pub rows: u16,
}

impl SessionInfo {
    /// 新建会话快照，相位为 `resolving`。
    pub fn new(
        id: impl Into<String>,
        conn_id: impl Into<String>,
        title: impl Into<String>,
        encoding: impl Into<String>,
        cols: u16,
        rows: u16,
        now: i64,
    ) -> Self {
        Self {
            id: id.into(),
            conn_id: conn_id.into(),
            title: title.into(),
            phase: SessionPhase::Resolving,
            exit: None,
            since: now,
            error: None,
            algo_risk: Vec::new(),
            suspect: false,
            tunnels: Vec::new(),
            rtt_ms: None,
            encoding: encoding.into(),
            cols: cols.max(1),
            rows: rows.max(1),
        }
    }

    /// 界面四态。
    pub const fn ui_state(&self) -> SessionUiState {
        self.phase.ui_state()
    }

    /// 应用一次迁移。`exit` 只在迁移给出时更新，避免被后续事件清空。
    pub fn apply(&mut self, transition: Transition, now: i64) {
        if self.phase != transition.phase {
            self.phase = transition.phase;
            self.since = now;
        }
        if let Some(exit) = transition.exit {
            self.exit = Some(exit);
        }
        if self.phase != SessionPhase::Ready {
            self.suspect = false;
        }
    }

    /// 记录失败原因。
    pub fn fail(&mut self, error: AppError) {
        self.error = Some(error);
    }

    /// 更新窗格尺寸；列行不小于 1。
    pub fn set_size(&mut self, cols: u16, rows: u16) {
        self.cols = cols.max(1);
        self.rows = rows.max(1);
    }

    /// 设置可疑标记。它不改变相位与界面态。
    pub fn set_suspect(&mut self, suspect: bool) {
        self.suspect = suspect && self.phase == SessionPhase::Ready;
    }

    /// 握手完成后记录本次启用的已废弃算法。
    pub fn set_algo_risk(&mut self, algorithms: Vec<String>) {
        self.algo_risk = algorithms;
    }

    /// 更新往返时延；静默期间不再更新。
    pub fn set_rtt(&mut self, rtt_ms: u32) {
        self.rtt_ms = Some(rtt_ms);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::phase::{transition, SessionEvent};

    fn ready() -> SessionInfo {
        let mut info = SessionInfo::new("s-0001", "c1", "web", "UTF-8", 80, 24, 0);
        for event in [
            SessionEvent::Resolved,
            SessionEvent::TcpConnected,
            SessionEvent::HandshakeDone,
            SessionEvent::AuthSucceeded,
            SessionEvent::PtyReady,
        ] {
            info.apply(transition(info.phase, event).expect("合法迁移"), 0);
        }
        info
    }

    #[test]
    fn should_derive_ui_state_from_phase() {
        let info = ready();
        assert_eq!(info.ui_state(), SessionUiState::Connected);
        assert_eq!(info.phase, SessionPhase::Ready);
    }

    #[test]
    fn should_clamp_size_to_one() {
        let mut info = ready();
        info.set_size(0, 0);
        assert_eq!((info.cols, info.rows), (1, 1));
        info.set_size(120, 40);
        assert_eq!((info.cols, info.rows), (120, 40));
    }

    #[test]
    fn should_keep_phase_when_marked_suspect() {
        let mut info = ready();
        info.set_suspect(true);
        assert!(info.suspect);
        assert_eq!(info.phase, SessionPhase::Ready);
        assert_eq!(info.ui_state(), SessionUiState::Connected);
        info.apply(
            transition(info.phase, SessionEvent::SilenceElapsed).expect("静默"),
            10,
        );
        assert!(info.suspect, "静默事件本身不应清除标记");
        info.set_suspect(false);
        assert!(!info.suspect);
    }

    #[test]
    fn should_record_exit_and_ignore_suspect_when_not_ready() {
        let mut info = ready();
        info.set_suspect(true);
        info.apply(
            transition(info.phase, SessionEvent::TransportLost).expect("异常断开"),
            20,
        );
        assert_eq!(info.exit, Some(SessionExit::RemoteAbnormal));
        assert!(!info.suspect, "离开 ready 后可疑标记应清除");
        assert_eq!(info.ui_state(), SessionUiState::Disconnected);
    }

    #[test]
    fn should_not_allow_suspect_before_ready() {
        let mut info = SessionInfo::new("s-0001", "c1", "web", "UTF-8", 80, 24, 0);
        info.set_suspect(true);
        assert!(!info.suspect);
    }
}
