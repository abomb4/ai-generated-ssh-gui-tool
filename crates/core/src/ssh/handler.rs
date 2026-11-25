//! russh 客户端回调（CMP-008）。
//!
//! Ref: TASK-0006 / FR-010、DD-0001 4.1.2「主机密钥」第 2 条、「边界与错误」
//!
//! 本模块只做三件事：把服务端公钥交给 `known_hosts::check` 判定、把需要用户确认的
//! 情形交回引擎等待应答、把协商结果与失败原因写进握手状态。russh 的类型不外传。

use std::fmt;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use russh::client;
use russh::keys::{HashAlg, PublicKeyOrCertificate};
use tokio::sync::watch;

use super::algorithms::NegotiatedAlgorithms;
use super::known_hosts::{self, HostKeyStatus};
use crate::config::HostKeyPolicy;
use crate::error::{AppError, ErrorCode};

/// 握手阶段对外可见的状态。
#[derive(Debug, Clone)]
pub enum HandshakePhase {
    /// 仍在协商
    Pending,
    /// 协商完成，携带本次实际使用的四组算法
    Ready(NegotiatedAlgorithms),
    /// 失败，携带可直接展示的错误对象
    Failed(AppError),
}

/// 需要用户确认的主机密钥。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostKeyRequest {
    /// 主机名或地址
    pub host: String,
    /// 端口
    pub port: u16,
    /// 服务端公钥类型，如 `ssh-ed25519`
    pub key_type: String,
    /// `SHA256:` 开头的指纹
    pub fingerprint: String,
    /// `known_hosts` 的判定结果，只会是 `Unknown` 或 `Changed`
    pub status: HostKeyStatus,
}

/// 用户对主机密钥确认请求的答复。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostKeyDecision {
    /// 接受本次连接；`remember` 为真时写入 `known_hosts`
    Accept {
        /// 是否记住该主机密钥
        remember: bool,
    },
    /// 拒绝本次连接
    Reject,
}

/// 主机密钥确认的承接方，由会话引擎实现：把请求交给界面并等待应答。
pub trait HostKeyPrompt: Send + Sync {
    /// 返回用户决定；实现方不得在未获答复时返回 `Accept`。
    fn decide(&self, request: HostKeyRequest) -> HostKeyDecisionFuture<'_>;
}

/// `HostKeyPrompt::decide` 返回的装箱 future，保持 trait 对象可用。
pub type HostKeyDecisionFuture<'a> = Pin<Box<dyn Future<Output = HostKeyDecision> + Send + 'a>>;

/// 传输层内部错误：把 russh 的错误收进 `AppError`，不让 russh 类型出本目录。
#[derive(Debug, Clone)]
pub struct TransportFailure {
    /// 对外的错误对象
    pub error: AppError,
}

impl TransportFailure {
    /// 用已有的错误对象包装。
    pub fn new(error: AppError) -> Self {
        Self { error }
    }

    /// 取出错误对象。
    pub fn into_app_error(self) -> AppError {
        self.error
    }
}

impl From<russh::Error> for TransportFailure {
    fn from(error: russh::Error) -> Self {
        Self::new(classify(&error))
    }
}

impl fmt::Display for TransportFailure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.error)
    }
}

impl std::error::Error for TransportFailure {}

/// 把 russh 的错误映射到错误码表。
///
/// 无共同算法 `E-NET-301`，连接超时 `E-NET-002`，被拒绝 `E-NET-001`，
/// 服务端主动关闭 `E-NET-302`，其余一律按握手失败 `E-NET-101` 处理。
pub fn classify(error: &russh::Error) -> AppError {
    match error {
        russh::Error::NoCommonAlgo { kind, ours, theirs } => {
            AppError::new(ErrorCode::NetNoCommonAlgorithm).with_detail(format!(
                "无共同算法（{kind:?}）：本端 {ours:?}，对端 {theirs:?}"
            ))
        }
        russh::Error::Disconnect | russh::Error::HUP => AppError::new(ErrorCode::NetDisconnected),
        russh::Error::ConnectionTimeout | russh::Error::Elapsed(_) => {
            AppError::new(ErrorCode::NetTimeout)
        }
        russh::Error::IO(io) => match io.kind() {
            std::io::ErrorKind::ConnectionRefused => AppError::new(ErrorCode::NetRefused),
            std::io::ErrorKind::TimedOut => AppError::new(ErrorCode::NetTimeout),
            _ => AppError::new(ErrorCode::NetHandshakeFailed).with_detail(io.to_string()),
        },
        other => AppError::new(ErrorCode::NetHandshakeFailed).with_detail(other.to_string()),
    }
}

/// 客户端回调：主机密钥判定与协商结果记录。
pub struct ClientHandler {
    host: String,
    port: u16,
    known_hosts_path: PathBuf,
    policy: HostKeyPolicy,
    prompt: Option<Arc<dyn HostKeyPrompt>>,
    prompt_timeout: Duration,
    phase: watch::Sender<HandshakePhase>,
}

impl ClientHandler {
    /// 创建回调并返回握手状态的接收端。
    ///
    /// `prompt` 为 `None` 时，未知主机按拒绝处理（等价严格模式）。
    pub(crate) fn new(
        host: String,
        port: u16,
        known_hosts_path: PathBuf,
        policy: HostKeyPolicy,
        prompt: Option<Arc<dyn HostKeyPrompt>>,
        prompt_timeout: Duration,
    ) -> (Self, watch::Receiver<HandshakePhase>) {
        let (phase, receiver) = watch::channel(HandshakePhase::Pending);
        let handler = Self {
            host,
            port,
            known_hosts_path,
            policy,
            prompt,
            prompt_timeout,
            phase,
        };
        (handler, receiver)
    }

    /// 判定并记录服务端密钥；失败时同步写进握手状态，供引擎取到错误码。
    async fn verify_server_key(
        &mut self,
        key: &PublicKeyOrCertificate,
    ) -> Result<bool, TransportFailure> {
        let public = key.public_key();
        let fingerprint = public.fingerprint(HashAlg::Sha256).to_string();
        let (key_type, blob) = split_public_key(&public)?;

        let status = known_hosts::check(
            &self.known_hosts_path,
            &self.host,
            self.port,
            &key_type,
            &blob,
        )
        .map_err(TransportFailure::new)?;

        match status {
            HostKeyStatus::Trusted => Ok(true),
            HostKeyStatus::Revoked => Err(TransportFailure::new(
                AppError::new(ErrorCode::HostKeyRevoked).with_detail(format!(
                    "{}:{} 的 {} 已被 @revoked 吊销，指纹 {fingerprint}",
                    self.host, self.port, key_type
                )),
            )),
            HostKeyStatus::Changed(recorded) => Err(TransportFailure::new(
                AppError::new(ErrorCode::HostKeyChanged).with_detail(format!(
                    "{}:{} 的主机密钥已变更：记录为 {}，本次为 {} {fingerprint}",
                    self.host, self.port, recorded.key_type, key_type
                )),
            )),
            HostKeyStatus::Unknown => self.confirm_unknown(key_type, blob, fingerprint).await,
        }
    }

    /// 未知主机：按策略询问或直接拒绝，接受且要求记住时追加记录。
    async fn confirm_unknown(
        &mut self,
        key_type: String,
        blob: String,
        fingerprint: String,
    ) -> Result<bool, TransportFailure> {
        if self.policy == HostKeyPolicy::Strict {
            return Err(TransportFailure::new(
                AppError::new(ErrorCode::HostKeyUnknown).with_hint("严格模式下未知主机一律拒绝"),
            ));
        }
        let Some(prompt) = self.prompt.clone() else {
            return Err(TransportFailure::new(
                AppError::new(ErrorCode::HostKeyUnknown).with_hint("没有可用的确认入口"),
            ));
        };
        let request = HostKeyRequest {
            host: self.host.clone(),
            port: self.port,
            key_type: key_type.clone(),
            fingerprint: fingerprint.clone(),
            status: HostKeyStatus::Unknown,
        };
        let decision = match tokio::time::timeout(self.prompt_timeout, prompt.decide(request)).await
        {
            Err(_) => {
                return Err(TransportFailure::new(
                    AppError::new(ErrorCode::HostKeyUnknown)
                        .with_hint("等待主机密钥确认超时，已按拒绝处理"),
                ));
            }
            Ok(decision) => decision,
        };
        match decision {
            HostKeyDecision::Accept { remember: false } => Ok(true),
            HostKeyDecision::Accept { remember: true } => {
                let line = format!("{key_type} {blob}");
                if let Err(error) =
                    known_hosts::learn(&self.known_hosts_path, &self.host, self.port, &line)
                {
                    tracing::warn!(
                        code = ErrorCode::HostKeyWriteFailed.as_str(),
                        host = self.host.as_str(),
                        detail = error.detail.as_deref().unwrap_or_default(),
                        "主机密钥写入失败，本次连接继续"
                    );
                }
                Ok(true)
            }
            HostKeyDecision::Reject => Err(TransportFailure::new(
                AppError::new(ErrorCode::HostKeyUnknown)
                    .with_hint("已拒绝该主机密钥")
                    .with_detail(format!("用户拒绝 {} 的 {fingerprint}", self.host)),
            )),
        }
    }
}

impl client::Handler for ClientHandler {
    type Error = TransportFailure;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let outcome = self.verify_server_key(server_public_key).await;
        if let Err(failure) = &outcome {
            self.phase
                .send_replace(HandshakePhase::Failed(failure.error.clone()));
        }
        outcome
    }

    async fn kex_done(
        &mut self,
        _shared_secret: Option<&[u8]>,
        names: &russh::Names,
        _session: &mut client::Session,
    ) -> Result<(), Self::Error> {
        let negotiated = NegotiatedAlgorithms::from_names(names);
        tracing::debug!(
            kex = negotiated.kex.as_str(),
            host_key = negotiated.host_key.as_str(),
            cipher = negotiated.cipher.as_str(),
            mac = negotiated.mac.as_str(),
            "算法协商完成"
        );
        self.phase.send_replace(HandshakePhase::Ready(negotiated));
        Ok(())
    }
}

/// 把公钥拆成「类型 + base64 主体」，与 `known_hosts` 的行格式一致。
pub(crate) fn split_public_key(
    public: &russh::keys::PublicKey,
) -> Result<(String, String), TransportFailure> {
    let openssh = public.to_openssh().map_err(|error| {
        TransportFailure::new(
            AppError::new(ErrorCode::HostKeyUnknown)
                .with_detail(format!("公钥无法序列化：{error}")),
        )
    })?;
    let mut fields = openssh.split_whitespace();
    let key_type = fields.next().unwrap_or_default().to_owned();
    let blob = fields.next().unwrap_or_default().to_owned();
    if key_type.is_empty() || blob.is_empty() {
        return Err(TransportFailure::new(
            AppError::new(ErrorCode::HostKeyUnknown).with_detail("公钥行缺少类型或主体"),
        ));
    }
    Ok((key_type, blob))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_map_no_common_algorithm_to_net_301() {
        let error = russh::Error::NoCommonAlgo {
            kind: russh::AlgorithmKind::Kex,
            ours: vec!["curve25519-sha256".to_owned()],
            theirs: vec!["diffie-hellman-group1-sha1".to_owned()],
        };
        assert_eq!(
            classify(&error).code,
            ErrorCode::NetNoCommonAlgorithm.as_str()
        );
    }

    #[test]
    fn should_map_disconnect_family_to_net_302() {
        assert_eq!(
            classify(&russh::Error::Disconnect).code,
            ErrorCode::NetDisconnected.as_str()
        );
        assert_eq!(
            classify(&russh::Error::HUP).code,
            ErrorCode::NetDisconnected.as_str()
        );
    }

    #[test]
    fn should_map_refused_io_to_net_001() {
        let io = std::io::Error::new(std::io::ErrorKind::ConnectionRefused, "refused");
        assert_eq!(
            classify(&russh::Error::IO(io)).code,
            ErrorCode::NetRefused.as_str()
        );
    }

    #[test]
    fn should_map_unknown_io_to_handshake_failure() {
        let io = std::io::Error::other("boom");
        assert_eq!(
            classify(&russh::Error::IO(io)).code,
            ErrorCode::NetHandshakeFailed.as_str()
        );
    }
}
