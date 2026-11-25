//! 会话任务：把传输、输出流水线与相位串起来（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-015、FR-018、DD-0001 4.1.1 关键流程第 1 至 5 条、第 9 条，3.2「会话状态机」
//!
//! 一个会话一个任务，命令统一走邮箱串行处理，任务内部不需要锁。传输与通道各抽一层
//! trait，测试用替身驱动，不依赖真实 sshd；真实实现见 `impl SessionTransport for SshTransport`。

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::sync::mpsc::UnboundedReceiver;

use super::batcher::{OutputBatch, FLUSH_INTERVAL};
use super::credit::ReadGate;
use super::info::SessionInfo;
use super::phase::{transition, SessionEvent, SessionPhase};
use super::pipeline::OutputPipeline;
use crate::error::{AppError, ErrorCode};
use crate::ssh::{
    AuthMethod, ChannelEvent, ConnectParams, InteractivePrompt, NegotiatedAlgorithms,
};

/// 列与行的最小值。
const MIN_DIMENSION: u16 = 1;

/// 会话命令。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SessionCommand {
    /// 原始字节输入，不参与批合并
    Input(Vec<u8>),
    /// 文本输入，按配置决定是否追加换行
    SendText {
        /// 文本内容
        text: String,
        /// 是否追加一个换行
        append_newline: bool,
    },
    /// 改变窗口大小
    Resize {
        /// 列数
        cols: u16,
        /// 行数
        rows: u16,
    },
    /// 界面确认消费到的批次位点
    Ack {
        /// 已确认的最大批序号
        seq: u64,
        /// 该点之前的累计已确认字节数
        bytes: u64,
    },
    /// 用户关闭
    Close,
}

/// 事件出口，由宿主实现（发事件、写 Channel）。
pub trait SessionSink: Send + Sync + 'static {
    /// 相位或快照变化
    fn state(&self, info: &SessionInfo);
    /// 一批输出，只带原始字节
    fn output(&self, batch: &OutputBatch);
    /// 会话结束
    fn exited(&self, info: &SessionInfo);
}

/// 通道能力。
pub trait SessionChannel: Send {
    /// 写入字节
    fn write<'a>(&'a self, data: &'a [u8]) -> OutcomeFuture<'a, ()>;
    /// 改变尺寸
    fn resize<'a>(&'a self, cols: u16, rows: u16) -> OutcomeFuture<'a, ()>;
    /// 取下一条通道事件
    fn next_event(&mut self) -> EventFuture<'_>;
    /// 关闭通道
    fn close<'a>(&'a self) -> OutcomeFuture<'a, ()>;
}

/// 传输能力。
pub trait SessionTransport: Send {
    /// 通道类型
    type Channel: SessionChannel;

    /// 建连并开始握手
    fn connect(params: ConnectParams) -> ConnectFuture<Self>
    where
        Self: Sized;
    /// 等待握手完成
    fn handshake(&mut self) -> HandshakeFuture<'_>;
    /// 认证
    fn authenticate<'a>(
        &'a mut self,
        user: &'a str,
        method: AuthMethod,
        interactive: &'a dyn InteractivePrompt,
        prompt_timeout: Duration,
    ) -> OutcomeFuture<'a, crate::ssh::AuthOutcome>;
    /// 开 PTY 与登录 shell
    fn open_pty<'a>(
        &'a mut self,
        term: &'a str,
        cols: u16,
        rows: u16,
    ) -> ChannelFuture<'a, Self::Channel>;
    /// 断开连接
    fn disconnect(&mut self) -> OutcomeFuture<'_, ()>;
}

/// 返回 `Result<(), AppError>` 的装箱 future。
pub type OutcomeFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T, AppError>> + Send + 'a>>;
/// 建连 future。
pub type ConnectFuture<T> = Pin<Box<dyn Future<Output = Result<T, AppError>> + Send>>;
/// 握手 future。
pub type HandshakeFuture<'a> =
    Pin<Box<dyn Future<Output = Result<NegotiatedAlgorithms, AppError>> + Send + 'a>>;
/// 开通道 future。
pub type ChannelFuture<'a, C> = Pin<Box<dyn Future<Output = Result<C, AppError>> + Send + 'a>>;
/// 取通道事件的 future。
pub type EventFuture<'a> = Pin<Box<dyn Future<Output = Option<ChannelEvent>> + Send + 'a>>;

/// 建会话需要的固定输入。
pub struct SessionSetup {
    /// 初始快照，相位为 `resolving`
    pub info: SessionInfo,
    /// 建连参数
    pub params: ConnectParams,
    /// 登录用户名
    pub user: String,
    /// 认证方式
    pub auth: AuthMethod,
    /// `TERM` 类型
    pub term: String,
    /// 初始列数
    pub cols: u16,
    /// 初始行数
    pub rows: u16,
    /// 登录后命令
    pub login_command: Option<String>,
    /// 主机密钥确认与质询应答的等待上限
    pub auth_prompt_timeout: Duration,
}

/// 会话任务。
pub struct SessionActor<T: SessionTransport> {
    info: SessionInfo,
    params: ConnectParams,
    user: String,
    auth: AuthMethod,
    term: String,
    cols: u16,
    rows: u16,
    login_command: Option<String>,
    auth_prompt_timeout: Duration,
    sink: Arc<dyn SessionSink>,
    interactive: Arc<dyn InteractivePrompt>,
    pipeline: OutputPipeline,
    transport: Option<T>,
    channel: Option<T::Channel>,
}

impl<T: SessionTransport> SessionActor<T> {
    /// 由固定输入与出口构造；`now` 作为批次计时起点。
    pub fn new(
        setup: SessionSetup,
        sink: Arc<dyn SessionSink>,
        interactive: Arc<dyn InteractivePrompt>,
        now: Instant,
    ) -> Self {
        Self {
            info: setup.info,
            params: setup.params,
            user: setup.user,
            auth: setup.auth,
            term: setup.term,
            cols: setup.cols.max(MIN_DIMENSION),
            rows: setup.rows.max(MIN_DIMENSION),
            login_command: setup.login_command,
            auth_prompt_timeout: setup.auth_prompt_timeout,
            sink,
            interactive,
            pipeline: OutputPipeline::new(now),
            transport: None,
            channel: None,
        }
    }

    /// 运行到会话结束，返回最终快照。
    pub async fn run(mut self, mut commands: UnboundedReceiver<SessionCommand>) -> SessionInfo {
        if let Err(error) = self.open(&mut commands).await {
            self.finish_with_error(error);
            return self.info;
        }
        let mut channel = match self.channel.take() {
            Some(channel) => channel,
            None => {
                self.finish_with_error(AppError::new(ErrorCode::IntlInvariantBroken));
                return self.info;
            }
        };
        self.send_login_command(&channel).await;
        let exit = self.pump(&mut channel, &mut commands).await;
        self.shutdown(channel, exit).await;
        self.info
    }

    /// 按「解析 → 建连 → 握手 → 认证 → PTY」推进相位。
    async fn open(
        &mut self,
        commands: &mut UnboundedReceiver<SessionCommand>,
    ) -> Result<(), AppError> {
        self.advance(SessionEvent::Resolved)?;
        let transport = await_step(T::connect(self.params.clone()), commands).await?;
        self.transport = Some(transport);
        self.advance(SessionEvent::TcpConnected)?;

        let handshake = self.transport_mut()?.handshake();
        let negotiated = await_step(handshake, commands).await?;
        self.info.set_algo_risk(negotiated.risk());
        self.advance(SessionEvent::HandshakeDone)?;

        let user = self.user.clone();
        let auth = self.auth.clone();
        let interactive = Arc::clone(&self.interactive);
        let prompt_timeout = self.auth_prompt_timeout;
        let authenticate =
            self.transport_mut()?
                .authenticate(&user, auth, interactive.as_ref(), prompt_timeout);
        await_step(authenticate, commands).await?;
        self.advance(SessionEvent::AuthSucceeded)?;

        let term = self.term.clone();
        let cols = self.cols;
        let rows = self.rows;
        let open_pty = self.transport_mut()?.open_pty(&term, cols, rows);
        let channel = await_step(open_pty, commands).await?;
        self.channel = Some(channel);
        self.advance(SessionEvent::PtyReady)?;
        Ok(())
    }

    /// 主循环：通道事件、命令邮箱、批冲刷三路 `select`。
    async fn pump(
        &mut self,
        channel: &mut T::Channel,
        commands: &mut UnboundedReceiver<SessionCommand>,
    ) -> PumpExit {
        loop {
            let now = Instant::now();
            let reading = self.reading_allowed(now);
            let pending = self.pipeline.pending_bytes() > 0;

            tokio::select! {
                event = channel.next_event(), if reading => {
                    if let Some(exit) = self.on_channel_event(event) {
                        return exit;
                    }
                }
                command = commands.recv() => {
                    match command {
                        None => return PumpExit::Ended(SessionEvent::CloseRequested),
                        Some(SessionCommand::Close) => {
                            return PumpExit::Ended(SessionEvent::CloseRequested);
                        }
                        Some(other) => {
                            if let Some(exit) = self.on_command(channel, other).await {
                                return exit;
                            }
                        }
                    }
                }
                _ = tokio::time::sleep(FLUSH_INTERVAL), if pending => {}
            }

            self.flush_and_send(Instant::now());
        }
    }

    /// 是否允许继续读通道：确认闸门正常且待发队列未满。
    fn reading_allowed(&mut self, now: Instant) -> bool {
        if self.pipeline.read_gate(now) != ReadGate::Running {
            return false;
        }
        self.pipeline.flush_ready(now)
    }

    /// 收到通道事件；返回 `Some` 表示会话结束。
    fn on_channel_event(&mut self, event: Option<ChannelEvent>) -> Option<PumpExit> {
        match event {
            Some(ChannelEvent::Data(data)) => {
                self.pipeline.on_output(&data);
                None
            }
            Some(ChannelEvent::Extended { data, .. }) => {
                self.pipeline.on_output(&data);
                None
            }
            Some(ChannelEvent::Eof) | Some(ChannelEvent::Close) => {
                Some(PumpExit::Ended(SessionEvent::RemoteEnded))
            }
            None => Some(PumpExit::Ended(SessionEvent::TransportLost)),
        }
    }

    /// 处理一条命令；返回 `Some` 表示会话结束。
    async fn on_command(
        &mut self,
        channel: &mut T::Channel,
        command: SessionCommand,
    ) -> Option<PumpExit> {
        match command {
            SessionCommand::Input(data) => {
                if data.is_empty() {
                    return None;
                }
                match channel.write(&data).await {
                    Ok(()) => None,
                    Err(error) => Some(PumpExit::Failed(error)),
                }
            }
            SessionCommand::SendText {
                text,
                append_newline,
            } => {
                if text.is_empty() {
                    return None;
                }
                let mut bytes = text.into_bytes();
                if append_newline {
                    bytes.push(b'\n');
                }
                match channel.write(&bytes).await {
                    Ok(()) => None,
                    Err(error) => Some(PumpExit::Failed(error)),
                }
            }
            SessionCommand::Resize { cols, rows } => {
                let cols = cols.max(MIN_DIMENSION);
                let rows = rows.max(MIN_DIMENSION);
                self.info.set_size(cols, rows);
                self.sink.state(&self.info);
                if let Err(error) = channel.resize(cols, rows).await {
                    tracing::warn!(code = error.code.as_str(), "窗口尺寸下发失败");
                }
                None
            }
            SessionCommand::Ack { seq, bytes } => {
                let bytes = usize::try_from(bytes).unwrap_or(usize::MAX);
                self.pipeline.on_ack(seq, bytes, Instant::now());
                None
            }
            SessionCommand::Close => Some(PumpExit::Ended(SessionEvent::CloseRequested)),
        }
    }

    /// 把就绪的批次移进待发队列，再按额度发给界面。
    fn flush_and_send(&mut self, now: Instant) {
        self.pipeline.flush_ready(now);
        while let Some(batch) = self.pipeline.take_sendable(now) {
            self.sink.output(&batch);
        }
    }

    /// 就绪后执行登录后命令；失败只记日志，不改相位。
    async fn send_login_command(&self, channel: &T::Channel) {
        let Some(command) = &self.login_command else {
            return;
        };
        let mut bytes = command.as_bytes().to_vec();
        bytes.push(b'\n');
        if let Err(error) = channel.write(&bytes).await {
            tracing::warn!(code = error.code.as_str(), "登录后命令写入失败");
        }
    }

    /// 结束阶段：发剩余批次、关通道、断连接、按事件收敛相位。
    async fn shutdown(&mut self, channel: T::Channel, exit: PumpExit) {
        self.flush_and_send(Instant::now());
        if let Err(error) = channel.close().await {
            tracing::debug!(detail = %error, "关闭通道失败");
        }
        if let Some(transport) = self.transport.as_mut() {
            if let Err(error) = transport.disconnect().await {
                tracing::debug!(detail = %error, "断开连接失败");
            }
        }
        match exit {
            PumpExit::Ended(event) => {
                if let Err(error) = self.advance(event) {
                    tracing::warn!(detail = %error, "收尾迁移失败");
                }
                if self.info.phase == SessionPhase::Closing {
                    if let Err(error) = self.advance(SessionEvent::Released) {
                        tracing::warn!(detail = %error, "释放迁移失败");
                    }
                }
            }
            PumpExit::Failed(error) => {
                self.info.fail(error);
                if let Err(error) = self.advance(SessionEvent::TransportLost) {
                    tracing::warn!(detail = %error, "异常收敛失败");
                }
            }
        }
        self.info.set_suspect(false);
        self.sink.exited(&self.info);
    }

    /// 连接阶段失败：填原因并收敛到 `failed`。
    fn finish_with_error(&mut self, error: AppError) {
        tracing::warn!(code = error.code.as_str(), detail = %error, "会话建立失败");
        self.info.fail(error);
        if let Err(inner) = self.advance(SessionEvent::Cancelled) {
            tracing::warn!(detail = %inner, "失败收敛迁移失败");
        }
        self.sink.state(&self.info);
        self.sink.exited(&self.info);
    }

    fn transport_mut(&mut self) -> Result<&mut T, AppError> {
        self.transport
            .as_mut()
            .ok_or_else(|| AppError::new(ErrorCode::IntlInvariantBroken).with_detail("传输未建立"))
    }

    /// 应用一次迁移并发事件；非法迁移返回 `E-INTL-001`。
    fn advance(&mut self, event: SessionEvent) -> Result<(), AppError> {
        let current = self.info.phase;
        let next = transition(current, event)?;
        self.info.apply(next, crate::util::now_ms());
        self.sink.state(&self.info);
        Ok(())
    }
}

/// 等一个连接步骤，同时留意命令邮箱里的取消。
///
/// 连接阶段没有主循环，若不在这里读邮箱，`session_cancel` 只能等任务建连完成才生效，
/// 慢网络下会留下悬挂的 TCP 与任务。
async fn await_step<F, T>(
    step: F,
    commands: &mut UnboundedReceiver<SessionCommand>,
) -> Result<T, AppError>
where
    F: Future<Output = Result<T, AppError>>,
{
    tokio::pin!(step);
    loop {
        tokio::select! {
            result = &mut step => return result,
            command = commands.recv() => {
                match command {
                    None | Some(SessionCommand::Close) => {
                        return Err(AppError::new(ErrorCode::AuthCancelled)
                            .with_hint("用户取消了连接"));
                    }
                    // 未就绪前的输入、尺寸、ack 没有意义，直接忽略。
                    Some(_) => continue,
                }
            }
        }
    }
}

/// 主循环的结束原因。
enum PumpExit {
    /// 正常事件收敛（远端结束或用户关闭）
    Ended(SessionEvent),
    /// 写失败等异常
    Failed(AppError),
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;
    use std::time::Duration;

    use tokio::sync::mpsc;

    use super::*;
    use crate::config::HostKeyPolicy;
    use crate::session::phase::SessionExit;
    use crate::ssh::{AlgorithmSelection, AuthOutcome, PromptRequest};

    /// 记录到替身里的调用。
    #[derive(Debug, Clone, PartialEq, Eq)]
    enum Call {
        Write(Vec<u8>),
        Resize(u16, u16),
        Close,
        Disconnect,
    }

    struct FakeChannel {
        events: Arc<Mutex<Vec<ChannelEvent>>>,
        calls: Arc<Mutex<Vec<Call>>>,
        fail_write: bool,
    }

    impl SessionChannel for FakeChannel {
        fn write<'a>(&'a self, data: &'a [u8]) -> OutcomeFuture<'a, ()> {
            Box::pin(async move {
                if self.fail_write {
                    return Err(AppError::new(ErrorCode::NetDisconnected));
                }
                self.calls
                    .lock()
                    .expect("锁未中毒")
                    .push(Call::Write(data.to_vec()));
                Ok(())
            })
        }

        fn resize<'a>(&'a self, cols: u16, rows: u16) -> OutcomeFuture<'a, ()> {
            Box::pin(async move {
                self.calls
                    .lock()
                    .expect("锁未中毒")
                    .push(Call::Resize(cols, rows));
                Ok(())
            })
        }

        fn next_event(&mut self) -> EventFuture<'_> {
            Box::pin(async move {
                let next = {
                    let mut events = self.events.lock().expect("锁未中毒");
                    if events.is_empty() {
                        None
                    } else {
                        Some(events.remove(0))
                    }
                };
                match next {
                    Some(event) => Some(event),
                    None => {
                        tokio::time::sleep(Duration::from_millis(5)).await;
                        None
                    }
                }
            })
        }

        fn close(&self) -> OutcomeFuture<'_, ()> {
            Box::pin(async move {
                self.calls.lock().expect("锁未中毒").push(Call::Close);
                Ok(())
            })
        }
    }

    struct FakeTransport {
        channel_events: Arc<Mutex<Vec<ChannelEvent>>>,
        calls: Arc<Mutex<Vec<Call>>>,
        fail_write: bool,
    }

    impl SessionTransport for FakeTransport {
        type Channel = FakeChannel;

        fn connect(params: ConnectParams) -> ConnectFuture<Self> {
            Box::pin(async move {
                if let Some(error) = params_timeout_error(&params) {
                    return Err(error);
                }
                Ok(FakeTransport {
                    channel_events: Arc::new(Mutex::new(Vec::new())),
                    calls: Arc::new(Mutex::new(Vec::new())),
                    fail_write: false,
                })
            })
        }

        fn handshake(&mut self) -> HandshakeFuture<'_> {
            Box::pin(async move {
                Ok(NegotiatedAlgorithms {
                    kex: "curve25519-sha256".to_owned(),
                    host_key: "ssh-ed25519".to_owned(),
                    cipher: "chacha20-poly1305@openssh.com".to_owned(),
                    mac: "hmac-sha2-256-etm@openssh.com".to_owned(),
                })
            })
        }

        fn authenticate<'a>(
            &'a mut self,
            _user: &'a str,
            _method: AuthMethod,
            _interactive: &'a dyn InteractivePrompt,
            _prompt_timeout: Duration,
        ) -> OutcomeFuture<'a, AuthOutcome> {
            Box::pin(async move { Ok(AuthOutcome::Password) })
        }

        fn open_pty(
            &mut self,
            _term: &str,
            _cols: u16,
            _rows: u16,
        ) -> ChannelFuture<'_, Self::Channel> {
            let events = self.channel_events.clone();
            let calls = self.calls.clone();
            let fail_write = self.fail_write;
            Box::pin(async move {
                Ok(FakeChannel {
                    events,
                    calls,
                    fail_write,
                })
            })
        }

        fn disconnect(&mut self) -> OutcomeFuture<'_, ()> {
            Box::pin(async move {
                self.calls.lock().expect("锁未中毒").push(Call::Disconnect);
                Ok(())
            })
        }
    }

    /// 用一个负超时表示「建连应当失败」，避免替身再引入额外参数。
    fn params_timeout_error(params: &ConnectParams) -> Option<AppError> {
        if params.timeout.is_zero() {
            return Some(AppError::new(ErrorCode::NetRefused));
        }
        None
    }

    struct FakeSink {
        states: Mutex<Vec<SessionPhase>>,
        outputs: Mutex<Vec<OutputBatch>>,
        exits: Mutex<Vec<Option<SessionExit>>>,
    }

    impl FakeSink {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                states: Mutex::new(Vec::new()),
                outputs: Mutex::new(Vec::new()),
                exits: Mutex::new(Vec::new()),
            })
        }

        fn phases(&self) -> Vec<SessionPhase> {
            self.states.lock().expect("锁未中毒").clone()
        }

        fn exit(&self) -> Option<SessionExit> {
            self.exits
                .lock()
                .expect("锁未中毒")
                .last()
                .copied()
                .flatten()
        }
    }

    impl SessionSink for FakeSink {
        fn state(&self, info: &SessionInfo) {
            self.states.lock().expect("锁未中毒").push(info.phase);
        }

        fn output(&self, batch: &OutputBatch) {
            self.outputs.lock().expect("锁未中毒").push(batch.clone());
        }

        fn exited(&self, info: &SessionInfo) {
            self.exits.lock().expect("锁未中毒").push(info.exit);
        }
    }

    struct NoPrompt;

    impl InteractivePrompt for NoPrompt {
        fn answer(&self, _request: PromptRequest) -> crate::ssh::AnswerFuture<'_> {
            Box::pin(async move { Ok(Vec::new()) })
        }
    }

    fn setup(login_command: Option<&str>) -> SessionSetup {
        let mut params = ConnectParams::new("example.com", 22, std::path::PathBuf::from("kh"));
        params.timeout = Duration::from_secs(10);
        params.algorithms = AlgorithmSelection::default();
        params.hostkey_policy = HostKeyPolicy::Ask;
        SessionSetup {
            info: SessionInfo::new("s-0001", "c-1", "web", "UTF-8", 80, 24, 0),
            params,
            user: "root".to_owned(),
            auth: AuthMethod::Password {
                password: "secret".to_owned(),
            },
            term: "xterm-256color".to_owned(),
            cols: 0,
            rows: 0,
            login_command: login_command.map(str::to_owned),
            auth_prompt_timeout: Duration::from_secs(120),
        }
    }

    #[tokio::test]
    async fn should_walk_phases_and_flush_output_batches() {
        let sink = FakeSink::new();
        let actor = SessionActor::<FakeTransport>::new(
            setup(None),
            sink.clone(),
            Arc::new(NoPrompt),
            Instant::now(),
        );
        let (_tx, rx) = mpsc::unbounded_channel();
        let info = actor.run(rx).await;

        assert_eq!(
            sink.phases(),
            vec![
                SessionPhase::Tcp,
                SessionPhase::Handshake,
                SessionPhase::Auth,
                SessionPhase::Pty,
                SessionPhase::Ready,
                SessionPhase::Closed,
            ]
        );
        assert_eq!(info.phase, SessionPhase::Closed);
        assert_eq!(sink.exit(), Some(SessionExit::RemoteAbnormal));
    }

    #[tokio::test]
    async fn should_report_failure_when_connect_fails() {
        let sink = FakeSink::new();
        let mut broken = setup(None);
        broken.params.timeout = Duration::ZERO;
        let actor = SessionActor::<FakeTransport>::new(
            broken,
            sink.clone(),
            Arc::new(NoPrompt),
            Instant::now(),
        );
        let (_tx, rx) = mpsc::unbounded_channel();
        let info = actor.run(rx).await;

        assert_eq!(info.phase, SessionPhase::Failed);
        assert_eq!(sink.exit(), Some(SessionExit::Error));
        let error = info.error.expect("必须带错误对象");
        assert_eq!(error.code, ErrorCode::NetRefused.as_str());
        assert_eq!(sink.phases().last().copied(), Some(SessionPhase::Failed));
    }

    #[tokio::test]
    async fn should_write_input_text_and_login_command() {
        let sink = FakeSink::new();
        let mut actor = SessionActor::<FakeTransport>::new(
            setup(Some("cd /srv")),
            sink,
            Arc::new(NoPrompt),
            Instant::now(),
        );
        let calls = Arc::new(Mutex::new(Vec::new()));
        let mut channel = FakeChannel {
            events: Arc::new(Mutex::new(Vec::new())),
            calls: calls.clone(),
            fail_write: false,
        };

        actor.send_login_command(&channel).await;
        let outcome = actor
            .on_command(&mut channel, SessionCommand::Input(b"ls".to_vec()))
            .await;
        assert!(outcome.is_none(), "正常写入不结束会话");

        let empty = actor
            .on_command(
                &mut channel,
                SessionCommand::SendText {
                    text: String::new(),
                    append_newline: true,
                },
            )
            .await;
        assert!(empty.is_none(), "空文本不写");

        let newline = actor
            .on_command(
                &mut channel,
                SessionCommand::SendText {
                    text: "pwd".to_owned(),
                    append_newline: true,
                },
            )
            .await;
        assert!(newline.is_none());

        actor
            .on_command(&mut channel, SessionCommand::Resize { cols: 0, rows: 0 })
            .await;

        let recorded = calls.lock().expect("锁未中毒").clone();
        assert_eq!(recorded[0], Call::Write(b"cd /srv\n".to_vec()));
        assert_eq!(recorded[1], Call::Write(b"ls".to_vec()));
        assert_eq!(recorded[2], Call::Write(b"pwd\n".to_vec()));
        assert_eq!(recorded[3], Call::Resize(1, 1));
        assert_eq!((actor.info.cols, actor.info.rows), (1, 1));
    }

    #[tokio::test]
    async fn should_end_with_abnormal_when_write_fails() {
        let sink = FakeSink::new();
        let mut actor = SessionActor::<FakeTransport>::new(
            setup(None),
            sink,
            Arc::new(NoPrompt),
            Instant::now(),
        );
        let mut channel = FakeChannel {
            events: Arc::new(Mutex::new(Vec::new())),
            calls: Arc::new(Mutex::new(Vec::new())),
            fail_write: true,
        };

        let outcome = actor
            .on_command(&mut channel, SessionCommand::Input(b"ls".to_vec()))
            .await;
        match outcome {
            Some(PumpExit::Failed(error)) => {
                assert_eq!(error.code, ErrorCode::NetDisconnected.as_str());
            }
            _ => panic!("写失败必须结束会话并带错误"),
        }
    }

    /// 建连迟迟不返回的替身，用来验证连接阶段的取消。
    struct SlowTransport;

    impl SessionTransport for SlowTransport {
        type Channel = FakeChannel;

        fn connect(_params: ConnectParams) -> ConnectFuture<Self> {
            Box::pin(async move {
                tokio::time::sleep(Duration::from_secs(30)).await;
                Ok(SlowTransport)
            })
        }

        fn handshake(&mut self) -> HandshakeFuture<'_> {
            Box::pin(async { Err(AppError::new(ErrorCode::NetDisconnected)) })
        }

        fn authenticate<'a>(
            &'a mut self,
            _user: &'a str,
            _method: AuthMethod,
            _interactive: &'a dyn InteractivePrompt,
            _prompt_timeout: Duration,
        ) -> OutcomeFuture<'a, AuthOutcome> {
            Box::pin(async { Err(AppError::new(ErrorCode::NetDisconnected)) })
        }

        fn open_pty<'a>(
            &'a mut self,
            _term: &'a str,
            _cols: u16,
            _rows: u16,
        ) -> ChannelFuture<'a, Self::Channel> {
            Box::pin(async { Err(AppError::new(ErrorCode::NetDisconnected)) })
        }

        fn disconnect(&mut self) -> OutcomeFuture<'_, ()> {
            Box::pin(async { Ok(()) })
        }
    }

    #[tokio::test]
    async fn should_abort_connect_when_cancelled() {
        let sink = FakeSink::new();
        let actor = SessionActor::<SlowTransport>::new(
            setup(None),
            sink.clone(),
            Arc::new(NoPrompt),
            Instant::now(),
        );
        let (tx, rx) = mpsc::unbounded_channel();
        let handle = tokio::spawn(actor.run(rx));
        tx.send(SessionCommand::Close).expect("发送取消");

        let outcome = tokio::time::timeout(Duration::from_secs(2), handle).await;
        let info = outcome.expect("取消应尽快结束").expect("任务结束");
        assert_eq!(info.phase, SessionPhase::Failed);
        assert_eq!(sink.exit(), Some(SessionExit::Error));
        assert_eq!(
            info.error.expect("必须带错误").code,
            ErrorCode::AuthCancelled.as_str()
        );
    }

    #[test]
    fn should_route_channel_events_to_pipeline_or_exit() {
        let sink = FakeSink::new();
        let mut actor = SessionActor::<FakeTransport>::new(
            setup(None),
            sink,
            Arc::new(NoPrompt),
            Instant::now(),
        );

        assert!(actor
            .on_channel_event(Some(ChannelEvent::Data(b"hi".to_vec())))
            .is_none());
        assert_eq!(actor.pipeline.pending_bytes(), 2, "数据先进聚合器");
        assert_eq!(actor.pipeline.replay(), b"hi", "同一份字节也进原文环");

        assert!(matches!(
            actor.on_channel_event(Some(ChannelEvent::Eof)),
            Some(PumpExit::Ended(SessionEvent::RemoteEnded))
        ));
        assert!(matches!(
            actor.on_channel_event(Some(ChannelEvent::Close)),
            Some(PumpExit::Ended(SessionEvent::RemoteEnded))
        ));
        assert!(matches!(
            actor.on_channel_event(None),
            Some(PumpExit::Ended(SessionEvent::TransportLost))
        ));
    }
}
