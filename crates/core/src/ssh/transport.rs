//! SSH 传输、认证入口与 PTY 通道（CMP-008）。
//!
//! Ref: TASK-0006 / FR-007、FR-010、FR-011、FR-018、DD-0001 4.1.2「建立」「通道」「释放」、5.1 API-088 至 API-092
//!
//! 建连只做三件事：解析地址、按超时建立 TCP、把流交给 russh 开始握手；握手结果与
//! 主机密钥请求经 `handler` 的共享状态与回调交回引擎。认证与通道操作都从这里进出，
//! 上层不接触 russh 类型。

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use russh::client;
use russh::{Channel, ChannelMsg, Disconnect};
use tokio::net::TcpStream;
use tokio::sync::watch;

use super::algorithms::{AlgorithmSelection, NegotiatedAlgorithms};
use super::auth::{self, AuthMethod, AuthOutcome, InteractivePrompt};
use super::handler::{classify, ClientHandler, HandshakePhase, HostKeyPrompt, TransportFailure};
use crate::config::HostKeyPolicy;
use crate::error::{AppError, ErrorCode};

/// 握手等待上限（DD 6.3 的 15s 口径）。
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(15);

/// 认证往返上限（DD 6.3 的 60s 口径）；等待用户应答的时间不计入。
const AUTH_ROUND_TIMEOUT: Duration = Duration::from_secs(60);

/// 主机密钥确认与质询应答的默认等待上限（`conn.auth_prompt_timeout_s` 缺省值）。
pub const DEFAULT_PROMPT_TIMEOUT: Duration = Duration::from_secs(120);

/// 列与行的最小取值。
const MIN_DIMENSION: u32 = 1;

/// 建连参数。
#[derive(Clone)]
pub struct ConnectParams {
    /// 主机名或 IP
    pub host: String,
    /// 端口
    pub port: u16,
    /// TCP 建连超时
    pub timeout: Duration,
    /// 四组算法选择
    pub algorithms: AlgorithmSelection,
    /// `known_hosts` 文件路径
    pub known_hosts_path: PathBuf,
    /// 未知主机策略
    pub hostkey_policy: HostKeyPolicy,
    /// 主机密钥确认入口；`None` 时未知主机一律拒绝
    pub prompt: Option<Arc<dyn HostKeyPrompt>>,
    /// 主机密钥确认的等待上限，超时按拒绝处理
    pub prompt_timeout: Duration,
}

impl ConnectParams {
    /// 用必填项建参数，其余取默认值：算法用架构默认清单，未知主机询问。
    pub fn new(host: impl Into<String>, port: u16, known_hosts_path: PathBuf) -> Self {
        Self {
            host: host.into(),
            port,
            timeout: Duration::from_secs(30),
            algorithms: AlgorithmSelection::default(),
            known_hosts_path,
            hostkey_policy: HostKeyPolicy::Ask,
            prompt: None,
            prompt_timeout: DEFAULT_PROMPT_TIMEOUT,
        }
    }
}

/// 一条已握手的 SSH 连接。
pub struct SshTransport {
    handle: client::Handle<ClientHandler>,
    phase: watch::Receiver<HandshakePhase>,
}

impl SshTransport {
    /// 解析地址并建立 TCP，随后开始握手；返回时握手仍在后台推进。
    ///
    /// 名称解析失败 `E-NET-003`，被拒绝 `E-NET-001`，超时 `E-NET-002`，
    /// 算法清单为空 `E-NET-301`。
    pub async fn connect(params: ConnectParams) -> Result<Self, AppError> {
        let preferred = params.algorithms.preferred()?;
        let addresses = resolve_addresses(&params.host, params.port).await?;
        let stream = open_stream(&addresses, params.timeout).await?;

        let (handler, phase) = ClientHandler::new(
            params.host,
            params.port,
            params.known_hosts_path,
            params.hostkey_policy,
            params.prompt,
            params.prompt_timeout,
        );

        let config = client::Config {
            preferred,
            nodelay: true,
            ..client::Config::default()
        };

        let handle = client::connect_stream(Arc::new(config), stream, handler)
            .await
            .map_err(TransportFailure::into_app_error)?;

        Ok(Self { handle, phase })
    }

    /// 等待握手结束，返回本次实际使用的四组算法。
    ///
    /// 主机密钥被阻断时返回对应错误码（`E-HOST-001` 至 `E-HOST-003`），
    /// 其余握手失败按 `handler::classify` 映射。
    pub async fn wait_handshake(
        &mut self,
        timeout: Duration,
    ) -> Result<NegotiatedAlgorithms, AppError> {
        let wait = async {
            loop {
                let current = self.phase.borrow().clone();
                match current {
                    HandshakePhase::Pending => {}
                    HandshakePhase::Ready(negotiated) => return Ok(negotiated),
                    HandshakePhase::Failed(error) => return Err(error),
                }
                let changed = self.phase.changed().await;
                if changed.is_err() {
                    return Err(AppError::new(ErrorCode::NetDisconnected));
                }
            }
        };

        match tokio::time::timeout(timeout, wait).await {
            Err(_) => Err(AppError::new(ErrorCode::NetTimeout).with_detail("握手超时")),
            Ok(result) => result,
        }
    }

    /// 本次连接的已废弃算法名；握手未完成时返回空数组。
    pub fn algo_risk(&self) -> Vec<String> {
        let current = self.phase.borrow().clone();
        match current {
            HandshakePhase::Ready(negotiated) => negotiated.risk(),
            _ => Vec::new(),
        }
    }

    /// 执行认证；握手未完成时先等握手。
    ///
    /// 凭据不被接受 `E-AUTH-001`，私钥不可用 `E-AUTH-002`，私钥口令错误 `E-AUTH-003`，
    /// 方式不被接受 `E-AUTH-004`，等待应答超时 `E-AUTH-201`；用户取消由上层收敛为 `E-AUTH-202`。
    pub async fn authenticate(
        &mut self,
        user: &str,
        method: AuthMethod,
        interactive: Option<&dyn InteractivePrompt>,
        prompt_timeout: Duration,
    ) -> Result<AuthOutcome, AppError> {
        self.wait_handshake(HANDSHAKE_TIMEOUT).await?;
        auth::authenticate(
            &mut self.handle,
            user,
            method,
            interactive,
            AUTH_ROUND_TIMEOUT,
            prompt_timeout,
        )
        .await
    }

    /// 开一个 session 通道，请求 PTY 与登录 shell。
    ///
    /// 列行小于 1 时夹到 1；通道或 PTY 失败按 `E-NET-101` 返回，连接仍可关闭。
    pub async fn open_pty(&self, term: &str, cols: u32, rows: u32) -> Result<SshChannel, AppError> {
        let cols = clamp_dimension(cols);
        let rows = clamp_dimension(rows);
        let channel = self
            .handle
            .channel_open_session()
            .await
            .map_err(|error| pty_failed(&error))?;
        channel
            .request_pty(true, term, cols, rows, 0, 0, &[])
            .await
            .map_err(|error| pty_failed(&error))?;
        channel
            .request_shell(true)
            .await
            .map_err(|error| pty_failed(&error))?;
        Ok(SshChannel { inner: channel })
    }

    /// 断开连接。调用方须先关闭通道，再调用本方法。
    pub async fn disconnect(&mut self) -> Result<(), AppError> {
        self.handle
            .disconnect(Disconnect::ByApplication, "", "zh-CN")
            .await
            .map_err(|error| classify(&error))
    }
}

/// 一个带 PTY 的会话通道。
pub struct SshChannel {
    inner: Channel<russh::client::Msg>,
}

impl SshChannel {
    /// 写入一段字节；失败按 `E-NET-302` 处理。
    pub async fn write(&self, data: &[u8]) -> Result<(), AppError> {
        let owned = data.to_vec();
        self.inner
            .data_bytes(owned)
            .await
            .map_err(|error| classify(&error))
    }

    /// 通知远端尺寸变化；列行小于 1 时夹到 1。
    pub async fn resize(&self, cols: u32, rows: u32) -> Result<(), AppError> {
        let cols = clamp_dimension(cols);
        let rows = clamp_dimension(rows);
        self.inner
            .window_change(cols, rows, 0, 0)
            .await
            .map_err(|error| classify(&error))
    }

    /// 取下一条通道事件；返回 `None` 表示通道已结束。
    pub async fn next_event(&mut self) -> Option<ChannelEvent> {
        loop {
            let message = self.inner.wait().await?;
            match message {
                ChannelMsg::Data { data } => return Some(ChannelEvent::Data(data.to_vec())),
                ChannelMsg::ExtendedData { data, ext } => {
                    return Some(ChannelEvent::Extended {
                        ext,
                        data: data.to_vec(),
                    });
                }
                ChannelMsg::Eof => return Some(ChannelEvent::Eof),
                ChannelMsg::Close => return Some(ChannelEvent::Close),
                _ => continue,
            }
        }
    }

    /// 先发 EOF 再关通道；通道已失效时按 `E-NET-302` 返回。
    pub async fn close(&self) -> Result<(), AppError> {
        if let Err(error) = self.inner.eof().await {
            tracing::debug!(detail = %error, "发送 EOF 失败，继续关闭通道");
        }
        self.inner.close().await.map_err(|error| classify(&error))
    }
}

/// 通道上的事件，只保留终端需要的那几种。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChannelEvent {
    /// 标准输出
    Data(Vec<u8>),
    /// 扩展数据，`ext` 为 1 时是标准错误
    Extended {
        /// 扩展数据类型
        ext: u32,
        /// 数据
        data: Vec<u8>,
    },
    /// 远端结束发送
    Eof,
    /// 通道关闭
    Close,
}

fn clamp_dimension(value: u32) -> u32 {
    if value < MIN_DIMENSION {
        return MIN_DIMENSION;
    }
    value
}

/// 解析主机与端口；失败按 `E-NET-003` 返回。
async fn resolve_addresses(host: &str, port: u16) -> Result<Vec<SocketAddr>, AppError> {
    let target = format!("{host}:{port}");
    let resolved = tokio::net::lookup_host(target.as_str())
        .await
        .map_err(|error| {
            AppError::new(ErrorCode::NetResolveFailed).with_detail(format!("{target}：{error}"))
        })?;
    let addresses: Vec<SocketAddr> = resolved.collect();
    if addresses.is_empty() {
        return Err(AppError::new(ErrorCode::NetResolveFailed)
            .with_detail(format!("{target} 没有可用地址")));
    }
    Ok(addresses)
}

/// 依次尝试解析出的地址；被拒绝 `E-NET-001`，超时 `E-NET-002`。
async fn open_stream(addresses: &[SocketAddr], timeout: Duration) -> Result<TcpStream, AppError> {
    let mut last_error: Option<AppError> = None;
    for address in addresses {
        match tokio::time::timeout(timeout, TcpStream::connect(address)).await {
            Err(_) => {
                return Err(AppError::new(ErrorCode::NetTimeout)
                    .with_detail(format!("连接 {address} 超时")));
            }
            Ok(Ok(stream)) => return Ok(stream),
            Ok(Err(error)) => last_error = Some(connect_failed(address, &error)),
        }
    }
    Err(last_error.unwrap_or_else(|| AppError::new(ErrorCode::NetRefused)))
}

fn connect_failed(address: &SocketAddr, error: &std::io::Error) -> AppError {
    let code = match error.kind() {
        std::io::ErrorKind::ConnectionRefused => ErrorCode::NetRefused,
        std::io::ErrorKind::TimedOut => ErrorCode::NetTimeout,
        _ => ErrorCode::NetRefused,
    };
    AppError::new(code).with_detail(format!("连接 {address} 失败：{error}"))
}

fn pty_failed(error: &russh::Error) -> AppError {
    let mapped = classify(error);
    AppError::new(ErrorCode::NetHandshakeFailed)
        .with_hint("打开终端通道失败，请检查服务端的 PTY 配置")
        .with_detail(format!("{}：{}", mapped.code, error))
}

impl crate::session::SessionChannel for SshChannel {
    fn write<'a>(&'a self, data: &'a [u8]) -> crate::session::actor::OutcomeFuture<'a, ()> {
        Box::pin(async move { SshChannel::write(self, data).await })
    }

    fn resize<'a>(&'a self, cols: u16, rows: u16) -> crate::session::actor::OutcomeFuture<'a, ()> {
        Box::pin(async move { SshChannel::resize(self, u32::from(cols), u32::from(rows)).await })
    }

    fn next_event(&mut self) -> crate::session::actor::EventFuture<'_> {
        Box::pin(async move { SshChannel::next_event(self).await })
    }

    fn close<'a>(&'a self) -> crate::session::actor::OutcomeFuture<'a, ()> {
        Box::pin(async move { SshChannel::close(self).await })
    }
}

impl crate::session::SessionTransport for SshTransport {
    type Channel = SshChannel;

    fn connect(params: ConnectParams) -> crate::session::actor::ConnectFuture<Self> {
        Box::pin(async move { SshTransport::connect(params).await })
    }

    fn handshake(&mut self) -> crate::session::actor::HandshakeFuture<'_> {
        Box::pin(async move { SshTransport::wait_handshake(self, HANDSHAKE_TIMEOUT).await })
    }

    fn authenticate<'a>(
        &'a mut self,
        user: &'a str,
        method: AuthMethod,
        interactive: &'a dyn InteractivePrompt,
        prompt_timeout: Duration,
    ) -> crate::session::actor::OutcomeFuture<'a, AuthOutcome> {
        Box::pin(async move {
            SshTransport::authenticate(self, user, method, Some(interactive), prompt_timeout).await
        })
    }

    fn open_pty<'a>(
        &'a mut self,
        term: &'a str,
        cols: u16,
        rows: u16,
    ) -> crate::session::actor::ChannelFuture<'a, Self::Channel> {
        Box::pin(async move {
            SshTransport::open_pty(self, term, u32::from(cols), u32::from(rows)).await
        })
    }

    fn disconnect(&mut self) -> crate::session::actor::OutcomeFuture<'_, ()> {
        Box::pin(async move { SshTransport::disconnect(self).await })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_clamp_dimension_to_one() {
        assert_eq!(clamp_dimension(0), MIN_DIMENSION);
        assert_eq!(clamp_dimension(1), 1);
        assert_eq!(clamp_dimension(120), 120);
    }

    #[test]
    fn should_map_refused_connect_to_net_001() {
        let address: SocketAddr = "127.0.0.1:9".parse().expect("地址合法");
        let io = std::io::Error::new(std::io::ErrorKind::ConnectionRefused, "refused");
        let error = connect_failed(&address, &io);
        assert_eq!(error.code, ErrorCode::NetRefused.as_str());
    }

    #[test]
    fn should_map_timed_out_connect_to_net_002() {
        let address: SocketAddr = "127.0.0.1:9".parse().expect("地址合法");
        let io = std::io::Error::new(std::io::ErrorKind::TimedOut, "timeout");
        let error = connect_failed(&address, &io);
        assert_eq!(error.code, ErrorCode::NetTimeout.as_str());
    }

    #[tokio::test]
    async fn should_resolve_ip_literal_without_dns() {
        let addresses = resolve_addresses("127.0.0.1", 2222)
            .await
            .expect("解析成功");
        assert_eq!(addresses, vec!["127.0.0.1:2222".parse().expect("地址合法")]);
    }

    #[tokio::test]
    async fn should_report_net_003_when_address_is_invalid() {
        let error = resolve_addresses("bad host name", 22)
            .await
            .expect_err("非法主机名必须报错");
        assert_eq!(error.code, ErrorCode::NetResolveFailed.as_str());
    }
}
