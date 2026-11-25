//! 会话相位状态机（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-015、DD-0001 3.2「会话状态机」、TP-020
//!
//! 相位是唯一真相，界面四态由它推导。迁移函数是纯函数：只回答「当前相位收到该事件后
//! 变成什么」，不碰 IO、不改自身状态，非法事件返回 `E-INTL-001` 并保持相位不变。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::error::{AppError, ErrorCode};

/// 会话相位。`resolving` 至 `pty` 为连接中。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SessionPhase {
    /// 解析主机名
    Resolving,
    /// TCP 已连接，等待握手
    Tcp,
    /// 握手与主机密钥校验
    Handshake,
    /// 认证与质询
    Auth,
    /// 申请 PTY
    Pty,
    /// 交互就绪
    Ready,
    /// 用户关闭，等待资源释放
    Closing,
    /// 已关闭
    Closed,
    /// 失败
    Failed,
}

/// 结束类型。只在 `closed` 与 `failed` 时有值。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export)]
pub enum SessionExit {
    /// 用户关闭
    User,
    /// 远端正常结束（exit-status 或 EOF）
    RemoteNormal,
    /// 传输层异常
    RemoteAbnormal,
    /// 连接或认证失败
    Error,
}

/// 界面四态。只由相位推导，不单独存储。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SessionUiState {
    /// 连接中
    Connecting,
    /// 已连接
    Connected,
    /// 已断开
    Disconnected,
    /// 失败
    Failed,
}

impl SessionPhase {
    /// 界面四态映射（DD 3.2 末段）。
    pub const fn ui_state(self) -> SessionUiState {
        match self {
            Self::Resolving | Self::Tcp | Self::Handshake | Self::Auth | Self::Pty => {
                SessionUiState::Connecting
            }
            Self::Ready => SessionUiState::Connected,
            Self::Closing | Self::Closed => SessionUiState::Disconnected,
            Self::Failed => SessionUiState::Failed,
        }
    }

    /// 是否还能接受重连。
    pub const fn can_reconnect(self) -> bool {
        matches!(self, Self::Closed)
    }
}

/// 驱动相位迁移的事件。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionEvent {
    /// 名称解析成功
    Resolved,
    /// 名称解析失败
    ResolveFailed,
    /// TCP 已连接
    TcpConnected,
    /// TCP 拒绝或超时
    TcpRejected,
    /// 握手完成且主机密钥通过
    HandshakeDone,
    /// 未知主机密钥，等待用户确认
    HostKeyPrompt,
    /// 主机密钥变更、已吊销或用户拒绝
    HostKeyRejected,
    /// 无共同算法
    NoCommonAlgorithm,
    /// 认证成功
    AuthSucceeded,
    /// 服务端发起质询
    AuthPrompt,
    /// 认证失败
    AuthFailed,
    /// 用户取消（含认证取消）
    Cancelled,
    /// PTY 就绪
    PtyReady,
    /// PTY 申请失败
    PtyFailed,
    /// 用户关闭标签或窗口
    CloseRequested,
    /// 远端正常结束
    RemoteEnded,
    /// 传输层异常
    TransportLost,
    /// 连续静默达到阈值
    SilenceElapsed,
    /// 用户重连
    Reconnect,
    /// 关闭流程完成，资源释放
    Released,
}

/// 一次迁移的结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Transition {
    /// 迁移后的相位
    pub phase: SessionPhase,
    /// 本次迁移产生的结束类型；不结束时为 `None`
    pub exit: Option<SessionExit>,
}

const fn done(phase: SessionPhase, exit: Option<SessionExit>) -> Transition {
    Transition { phase, exit }
}

/// 计算迁移。非法事件返回 `E-INTL-001`，相位不变（纯函数，无副作用）。
pub fn transition(current: SessionPhase, event: SessionEvent) -> Result<Transition, AppError> {
    use SessionEvent as E;
    use SessionPhase as P;

    let next = match (current, event) {
        (P::Resolving, E::Resolved) => done(P::Tcp, None),
        (P::Resolving, E::ResolveFailed) => done(P::Failed, Some(SessionExit::Error)),
        (P::Tcp, E::TcpConnected) => done(P::Handshake, None),
        (P::Tcp, E::TcpRejected) => done(P::Failed, Some(SessionExit::Error)),
        (P::Handshake, E::HandshakeDone) => done(P::Auth, None),
        (P::Handshake, E::HostKeyPrompt) => done(P::Handshake, None),
        (P::Handshake, E::HostKeyRejected) => done(P::Failed, Some(SessionExit::Error)),
        (P::Handshake, E::NoCommonAlgorithm) => done(P::Failed, Some(SessionExit::Error)),
        (P::Auth, E::AuthSucceeded) => done(P::Pty, None),
        (P::Auth, E::AuthPrompt) => done(P::Auth, None),
        (P::Auth, E::AuthFailed) => done(P::Failed, Some(SessionExit::Error)),
        (P::Pty, E::PtyReady) => done(P::Ready, None),
        (P::Pty, E::PtyFailed) => done(P::Failed, Some(SessionExit::Error)),
        (P::Ready, E::CloseRequested) => done(P::Closing, Some(SessionExit::User)),
        (P::Ready, E::RemoteEnded) => done(P::Closed, Some(SessionExit::RemoteNormal)),
        (P::Ready, E::TransportLost) => done(P::Closed, Some(SessionExit::RemoteAbnormal)),
        (P::Ready, E::SilenceElapsed) => done(P::Ready, None),
        (P::Closing, E::Released) => done(P::Closed, None),
        (P::Failed, E::CloseRequested) => done(P::Closing, Some(SessionExit::Error)),
        (P::Closed, E::CloseRequested) => done(P::Closing, None),
        (P::Closed, E::Reconnect) => done(P::Resolving, None),
        // 连接过程中的取消：解析至 PTY 任一段都可中止
        (P::Resolving | P::Tcp | P::Handshake | P::Auth | P::Pty, E::Cancelled) => {
            done(P::Failed, Some(SessionExit::Error))
        }
        _ => {
            return Err(AppError::new(ErrorCode::IntlInvariantBroken)
                .with_detail(format!("非法会话迁移：{current:?} 收到 {event:?}")));
        }
    };
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_walk_happy_path_to_ready() {
        let mut phase = SessionPhase::Resolving;
        for event in [
            SessionEvent::Resolved,
            SessionEvent::TcpConnected,
            SessionEvent::HandshakeDone,
            SessionEvent::AuthSucceeded,
            SessionEvent::PtyReady,
        ] {
            phase = transition(phase, event).expect("合法迁移").phase;
        }
        assert_eq!(phase, SessionPhase::Ready);
        assert_eq!(phase.ui_state(), SessionUiState::Connected);
    }

    #[test]
    fn should_map_four_ui_states() {
        assert_eq!(
            SessionPhase::Resolving.ui_state(),
            SessionUiState::Connecting
        );
        assert_eq!(SessionPhase::Pty.ui_state(), SessionUiState::Connecting);
        assert_eq!(SessionPhase::Ready.ui_state(), SessionUiState::Connected);
        assert_eq!(
            SessionPhase::Closing.ui_state(),
            SessionUiState::Disconnected
        );
        assert_eq!(
            SessionPhase::Closed.ui_state(),
            SessionUiState::Disconnected
        );
        assert_eq!(SessionPhase::Failed.ui_state(), SessionUiState::Failed);
    }

    #[test]
    fn should_keep_phase_on_silence() {
        let transition = transition(SessionPhase::Ready, SessionEvent::SilenceElapsed)
            .expect("静默只置可疑标记");
        assert_eq!(transition.phase, SessionPhase::Ready);
        assert_eq!(transition.exit, None);
    }

    #[test]
    fn should_distinguish_normal_and_abnormal_end() {
        let normal = transition(SessionPhase::Ready, SessionEvent::RemoteEnded).expect("正常结束");
        assert_eq!(normal.exit, Some(SessionExit::RemoteNormal));
        let abnormal =
            transition(SessionPhase::Ready, SessionEvent::TransportLost).expect("异常断开");
        assert_eq!(abnormal.exit, Some(SessionExit::RemoteAbnormal));
    }

    #[test]
    fn should_reject_illegal_transitions() {
        let cases = [
            (SessionPhase::Ready, SessionEvent::AuthSucceeded),
            (SessionPhase::Ready, SessionEvent::PtyReady),
            (SessionPhase::Closed, SessionEvent::PtyReady),
            (SessionPhase::Closing, SessionEvent::RemoteEnded),
            (SessionPhase::Failed, SessionEvent::Reconnect),
            (SessionPhase::Resolving, SessionEvent::PtyReady),
        ];
        for (phase, event) in cases {
            let error = transition(phase, event).expect_err("应拒绝非法迁移");
            assert_eq!(error.code, "E-INTL-001");
        }
    }

    #[test]
    fn should_reconnect_only_from_closed() {
        let transition = transition(SessionPhase::Closed, SessionEvent::Reconnect).expect("重连");
        assert_eq!(transition.phase, SessionPhase::Resolving);
        assert!(SessionPhase::Closed.can_reconnect());
        assert!(!SessionPhase::Failed.can_reconnect());
    }
}
