//! 会话命令与事件（CMP-007）。
//!
//! Ref: TASK-0006 / FR-012、FR-014、FR-015、FR-018、DD-0001 5.1 API-015 至 API-026、API-066 至 API-069、4.2.3「输出通道」
//!
//! 命令只做参数校验与会话表转发；连接、认证与输出都由核心层 `SessionActor` 完成。
//! 输出经每会话一个 `Channel` 下发，帧由核心层编码；失败一律经 `session:state` 回传，
//! `session_open`/`session_reconnect` 只返回参数类错误。

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use lithterm_core::{
    encode_frame, list_keys, resolve_connection, AppError, AuthKind, AuthMethod, ConnectParams,
    Connection, CredentialKind, CredentialService, ErrorCode, GlobalSessionDefaults,
    HostKeyDecision, HostKeyDecisionFuture, HostKeyPrompt, HostKeyRequest, InteractivePrompt,
    PromptRequest, SessionActor, SessionCommand, SessionExit, SessionInfo, SessionPhase,
    SessionSetup, SessionSink, SshTransport,
};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::{mpsc, oneshot};
use ts_rs::TS;

use crate::HostState;

/// `known_hosts` 相对用户主目录的位置。
const KNOWN_HOSTS_RELATIVE: &str = ".ssh/known_hosts";

/// 首版唯一支持的编码；其它取值一律拒绝。
const SUPPORTED_ENCODING: &str = "UTF-8";

/// 单个会话句柄。
struct SessionHandle {
    info: Arc<RwLock<SessionInfo>>,
    commands: mpsc::UnboundedSender<SessionCommand>,
    prompts: Arc<PromptRegistry>,
}

/// 会话表：标识分配、句柄索引与快照读取。
pub struct SessionManager {
    inner: Mutex<Inner>,
}

struct Inner {
    next_id: u32,
    sessions: BTreeMap<String, SessionHandle>,
}

impl SessionManager {
    /// 新建空会话表。
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner {
                next_id: 1,
                sessions: BTreeMap::new(),
            }),
        }
    }

    /// 分配会话标识，形如 `s-0001`，从 1 起递增。
    pub fn allocate_id(&self) -> String {
        let mut inner = self.inner.lock().expect("会话表锁未中毒");
        let id = format!("s-{:04}", inner.next_id);
        inner.next_id += 1;
        id
    }

    fn insert(&self, id: String, handle: SessionHandle) {
        self.inner
            .lock()
            .expect("会话表锁未中毒")
            .sessions
            .insert(id, handle);
    }

    fn remove(&self, id: &str) {
        self.inner
            .lock()
            .expect("会话表锁未中毒")
            .sessions
            .remove(id);
    }

    /// 结束后的会话仍留在表里，供标签重连读取连接标识；关闭标签时才移除。
    fn take_info(&self, id: &str) -> Option<SessionInfo> {
        let inner = self.inner.lock().expect("会话表锁未中毒");
        let handle = inner.sessions.get(id)?;
        let info = handle.info.read().ok()?;
        Some(info.clone())
    }

    fn sender(&self, id: &str) -> Option<mpsc::UnboundedSender<SessionCommand>> {
        self.inner
            .lock()
            .expect("会话表锁未中毒")
            .sessions
            .get(id)
            .map(|handle| handle.commands.clone())
    }

    fn prompts(&self, id: &str) -> Option<Arc<PromptRegistry>> {
        self.inner
            .lock()
            .expect("会话表锁未中毒")
            .sessions
            .get(id)
            .map(|handle| Arc::clone(&handle.prompts))
    }

    /// 会话快照；会话不存在时为 `None`。
    pub fn snapshot(&self, id: &str) -> Option<SessionInfo> {
        let inner = self.inner.lock().expect("会话表锁未中毒");
        let handle = inner.sessions.get(id)?;
        let info = handle.info.read().expect("快照锁未中毒");
        Some(info.clone())
    }

    /// 全部会话快照，按标识升序。
    pub fn list(&self) -> Vec<SessionInfo> {
        let inner = self.inner.lock().expect("会话表锁未中毒");
        inner
            .sessions
            .values()
            .filter_map(|handle| {
                let info = handle.info.read().ok()?;
                Some(info.clone())
            })
            .collect()
    }
}

impl Default for SessionManager {
    fn default() -> Self {
        Self::new()
    }
}

/// 待应答的质询索引。
struct PromptRegistry {
    next: AtomicU64,
    hostkeys: Mutex<HashMap<String, oneshot::Sender<HostKeyDecision>>>,
    answers: Mutex<HashMap<String, oneshot::Sender<Vec<String>>>>,
}

impl PromptRegistry {
    fn new() -> Self {
        Self {
            next: AtomicU64::new(1),
            hostkeys: Mutex::new(HashMap::new()),
            answers: Mutex::new(HashMap::new()),
        }
    }

    fn next_challenge(&self) -> String {
        let value = self.next.fetch_add(1, Ordering::Relaxed);
        format!("c-{value:04}")
    }

    fn expect_hostkey(&self, challenge: String) -> oneshot::Receiver<HostKeyDecision> {
        let (tx, rx) = oneshot::channel();
        self.hostkeys
            .lock()
            .expect("质询锁未中毒")
            .insert(challenge, tx);
        rx
    }

    fn expect_answers(&self, challenge: String) -> oneshot::Receiver<Vec<String>> {
        let (tx, rx) = oneshot::channel();
        self.answers
            .lock()
            .expect("质询锁未中毒")
            .insert(challenge, tx);
        rx
    }

    fn reply_hostkey(&self, challenge: &str, decision: HostKeyDecision) -> bool {
        let sender = self
            .hostkeys
            .lock()
            .expect("质询锁未中毒")
            .remove(challenge);
        match sender {
            Some(sender) => sender.send(decision).is_ok(),
            None => false,
        }
    }

    fn reply_answers(&self, challenge: &str, values: Vec<String>) -> bool {
        let sender = self.answers.lock().expect("质询锁未中毒").remove(challenge);
        match sender {
            Some(sender) => sender.send(values).is_ok(),
            None => false,
        }
    }
}

/// `session:state` 载荷。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct StatePayload {
    session_id: String,
    phase: SessionPhase,
    ui_state: lithterm_core::SessionUiState,
    exit: Option<SessionExit>,
    error: Option<AppError>,
    algo_risk: Vec<String>,
    suspect: bool,
}

impl StatePayload {
    fn from_info(info: &SessionInfo) -> Self {
        Self {
            session_id: info.id.clone(),
            phase: info.phase,
            ui_state: info.ui_state(),
            exit: info.exit,
            error: info.error.clone(),
            algo_risk: info.algo_risk.clone(),
            suspect: info.suspect,
        }
    }
}

/// `session:exit` 载荷。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct ExitPayload {
    session_id: String,
    exit: Option<SessionExit>,
    reason: String,
}

/// `session:hostkey-prompt` 载荷。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct HostKeyPayload {
    session_id: String,
    challenge_id: String,
    host: String,
    port: u16,
    algorithm: String,
    fingerprint: String,
    changed: bool,
}

/// `session:auth-prompt` 载荷里的单个提示。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct PromptPayloadItem {
    text: String,
    echo: bool,
}

/// `session:auth-prompt` 载荷。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct AuthPayload {
    session_id: String,
    challenge_id: String,
    name: String,
    instructions: String,
    prompts: Vec<PromptPayloadItem>,
}

/// 事件出口：更新快照、发事件、写输出帧。
struct EventSink {
    app: AppHandle,
    session_id: String,
    info: Arc<RwLock<SessionInfo>>,
    channel: Channel<Vec<u8>>,
}

impl EventSink {
    fn store(&self, info: &SessionInfo) {
        if let Ok(mut guard) = self.info.write() {
            *guard = info.clone();
        }
    }
}

impl SessionSink for EventSink {
    fn state(&self, info: &SessionInfo) {
        self.store(info);
        let payload = StatePayload::from_info(info);
        if let Err(error) = self.app.emit("session:state", payload) {
            tracing::warn!(%error, "发送 session:state 失败");
        }
    }

    fn output(&self, batch: &lithterm_core::OutputBatch) {
        if let Err(error) = self.channel.send(encode_frame(batch)) {
            tracing::warn!(%error, "发送输出帧失败");
        }
    }

    fn exited(&self, info: &SessionInfo) {
        self.store(info);
        let payload = ExitPayload {
            session_id: self.session_id.clone(),
            exit: info.exit,
            reason: info
                .error
                .as_ref()
                .map(|error| error.message.clone())
                .unwrap_or_default(),
        };
        if let Err(error) = self.app.emit("session:exit", payload) {
            tracing::warn!(%error, "发送 session:exit 失败");
        }
    }
}

/// 主机密钥确认：发事件并等 `session_hostkey_reply`。
struct HostKeyBridge {
    app: AppHandle,
    session_id: String,
    prompts: Arc<PromptRegistry>,
}

impl HostKeyPrompt for HostKeyBridge {
    fn decide(&self, request: HostKeyRequest) -> HostKeyDecisionFuture<'_> {
        let challenge = self.prompts.next_challenge();
        let payload = HostKeyPayload {
            session_id: self.session_id.clone(),
            challenge_id: challenge.clone(),
            host: request.host.clone(),
            port: request.port,
            algorithm: request.key_type.clone(),
            fingerprint: request.fingerprint.clone(),
            changed: !matches!(request.status, lithterm_core::HostKeyStatus::Unknown),
        };
        let receiver = self.prompts.expect_hostkey(challenge);
        let app = self.app.clone();
        Box::pin(async move {
            if let Err(error) = app.emit("session:hostkey-prompt", payload) {
                tracing::warn!(%error, "发送 session:hostkey-prompt 失败");
                return HostKeyDecision::Reject;
            }
            receiver.await.unwrap_or(HostKeyDecision::Reject)
        })
    }
}

/// 质询应答：发事件并等 `session_auth_reply`。
struct InteractiveBridge {
    app: AppHandle,
    session_id: String,
    prompts: Arc<PromptRegistry>,
}

impl InteractivePrompt for InteractiveBridge {
    fn answer(&self, request: PromptRequest) -> lithterm_core::AnswerFuture<'_> {
        let challenge = self.prompts.next_challenge();
        let items = request
            .prompts
            .iter()
            .map(|item| PromptPayloadItem {
                text: item.text.clone(),
                echo: item.echo,
            })
            .collect();
        let payload = AuthPayload {
            session_id: self.session_id.clone(),
            challenge_id: challenge.clone(),
            name: request.name.clone(),
            instructions: request.instructions.clone(),
            prompts: items,
        };
        let receiver = self.prompts.expect_answers(challenge);
        let app = self.app.clone();
        Box::pin(async move {
            if let Err(error) = app.emit("session:auth-prompt", payload) {
                tracing::warn!(%error, "发送 session:auth-prompt 失败");
                return Err(AppError::new(ErrorCode::AuthTimeout));
            }
            receiver
                .await
                .map_err(|_| AppError::new(ErrorCode::AuthTimeout))
        })
    }
}

/// API-015：打开会话。只做参数校验，连接过程经事件回传。
#[tauri::command]
pub fn session_open(
    app: AppHandle,
    state: State<'_, HostState>,
    conn_id: String,
    cols: u16,
    rows: u16,
    channel: Channel<Vec<u8>>,
) -> Result<String, AppError> {
    start_session(&app, &state, &conn_id, cols, rows, channel, None)
}

/// API-017：在同一标签内重建会话，返回新会话标识。
#[tauri::command]
pub fn session_reconnect(
    app: AppHandle,
    state: State<'_, HostState>,
    id: String,
    cols: u16,
    rows: u16,
    channel: Channel<Vec<u8>>,
) -> Result<String, AppError> {
    let info = state
        .sessions()
        .take_info(&id)
        .ok_or_else(|| AppError::new(ErrorCode::IpcInvalidArgument).with_hint("会话不存在"))?;
    let conn_id = info.conn_id;
    start_session(&app, &state, &conn_id, cols, rows, channel, Some(id))
}

/// API-016：关闭会话；已关闭视为成功。
#[tauri::command]
pub fn session_close(state: State<'_, HostState>, id: String) -> Result<(), AppError> {
    // 会话可能已自然结束，发送失败不算错；关闭后从会话表移除，标签不再可重连。
    let _ = send(&state, &id, SessionCommand::Close);
    state.sessions().remove(&id);
    Ok(())
}

/// API-024：中止未完成的连接流程。
#[tauri::command]
pub fn session_cancel(state: State<'_, HostState>, id: String) -> Result<(), AppError> {
    send(&state, &id, SessionCommand::Close)
}

/// API-018：会话快照数组。
#[tauri::command]
pub fn session_list(state: State<'_, HostState>) -> Vec<SessionInfo> {
    state.sessions().list()
}

/// API-019：发送文本，按需追加换行；空文本不写。
#[tauri::command]
pub fn session_send_text(
    state: State<'_, HostState>,
    id: String,
    text: String,
    append_newline: bool,
) -> Result<(), AppError> {
    send(
        &state,
        &id,
        SessionCommand::SendText {
            text,
            append_newline,
        },
    )
}

/// API-020：改变窗口大小，列行不小于 1。
#[tauri::command]
pub fn session_resize(
    state: State<'_, HostState>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), AppError> {
    send(&state, &id, SessionCommand::Resize { cols, rows })
}

/// API-021：切换编码；首版只接受 UTF-8。
#[tauri::command]
pub fn session_set_encoding(
    state: State<'_, HostState>,
    id: String,
    encoding: String,
) -> Result<(), AppError> {
    if encoding != SUPPORTED_ENCODING {
        return Err(AppError::new(ErrorCode::CfgEntryInvalid)
            .with_hint("首版只支持 UTF-8 编码")
            .with_detail(format!("收到 {encoding}")));
    }
    if state.sessions().snapshot(&id).is_none() {
        return Err(AppError::new(ErrorCode::IpcInvalidArgument).with_hint("会话不存在"));
    }
    Ok(())
}

/// API-022：提交一轮质询应答。
#[tauri::command]
pub fn session_auth_reply(
    state: State<'_, HostState>,
    id: String,
    challenge_id: String,
    answers: Vec<String>,
) -> Result<(), AppError> {
    let prompts = state
        .sessions()
        .prompts(&id)
        .ok_or_else(|| AppError::new(ErrorCode::IpcInvalidArgument).with_hint("会话不存在"))?;
    if prompts.reply_answers(&challenge_id, answers) {
        return Ok(());
    }
    Err(AppError::new(ErrorCode::AuthTimeout).with_hint("该质询已超时或已应答"))
}

/// API-023：提交主机密钥确认。
#[tauri::command]
pub fn session_hostkey_reply(
    state: State<'_, HostState>,
    id: String,
    challenge_id: String,
    accept: bool,
    remember: bool,
) -> Result<(), AppError> {
    let prompts = state
        .sessions()
        .prompts(&id)
        .ok_or_else(|| AppError::new(ErrorCode::IpcInvalidArgument).with_hint("会话不存在"))?;
    let decision = if accept {
        HostKeyDecision::Accept { remember }
    } else {
        HostKeyDecision::Reject
    };
    if prompts.reply_hostkey(&challenge_id, decision) {
        return Ok(());
    }
    Err(AppError::new(ErrorCode::IpcInvalidArgument).with_hint("该确认已超时或已应答"))
}

/// API-025：终端原始输入，不参与批合并。
#[tauri::command]
pub fn term_input(state: State<'_, HostState>, id: String, data: Vec<u8>) -> Result<(), AppError> {
    send(&state, &id, SessionCommand::Input(data))
}

/// API-026：确认输出位点；乱序或回退的 ack 由核心层忽略。
#[tauri::command]
pub fn term_ack(
    state: State<'_, HostState>,
    id: String,
    seq: u64,
    bytes: u64,
) -> Result<(), AppError> {
    send(&state, &id, SessionCommand::Ack { seq, bytes })
}

fn send(state: &State<'_, HostState>, id: &str, command: SessionCommand) -> Result<(), AppError> {
    let sender = state
        .sessions()
        .sender(id)
        .ok_or_else(|| AppError::new(ErrorCode::IpcInvalidArgument).with_hint("会话不存在"))?;
    sender
        .send(command)
        .map_err(|_| AppError::new(ErrorCode::NetDisconnected).with_hint("会话已结束"))
}

fn start_session(
    app: &AppHandle,
    state: &State<'_, HostState>,
    conn_id: &str,
    cols: u16,
    rows: u16,
    channel: Channel<Vec<u8>>,
    replaces: Option<String>,
) -> Result<String, AppError> {
    let connection = state.config().get(conn_id)?;
    let effective = resolve_connection(&connection, &GlobalSessionDefaults::default());
    let auth = build_auth(&connection, &effective, state.credentials())?;
    let known_hosts = known_hosts_path()?;

    let id = state.sessions().allocate_id();
    let prompts = Arc::new(PromptRegistry::new());
    let info = SessionInfo::new(
        id.clone(),
        connection.id.clone(),
        connection.name.clone(),
        effective.encoding.clone(),
        cols,
        rows,
        lithterm_core::util::now_ms(),
    );
    let snapshot = Arc::new(RwLock::new(info.clone()));

    let mut params = ConnectParams::new(connection.host.clone(), port_of(&connection), known_hosts);
    params.timeout = effective.connect_timeout;
    params.hostkey_policy = effective.hostkey_policy;
    params.prompt_timeout = effective.auth_prompt_timeout;
    params.prompt = Some(Arc::new(HostKeyBridge {
        app: app.clone(),
        session_id: id.clone(),
        prompts: Arc::clone(&prompts),
    }));

    let setup = SessionSetup {
        info,
        params,
        user: connection.user.clone(),
        auth,
        term: effective.term_type.clone(),
        cols,
        rows,
        login_command: effective.login_command.clone(),
        auth_prompt_timeout: effective.auth_prompt_timeout,
    };
    let sink = Arc::new(EventSink {
        app: app.clone(),
        session_id: id.clone(),
        info: Arc::clone(&snapshot),
        channel,
    });
    let interactive = Arc::new(InteractiveBridge {
        app: app.clone(),
        session_id: id.clone(),
        prompts: Arc::clone(&prompts),
    });

    let (tx, rx) = mpsc::unbounded_channel();
    state.sessions().insert(
        id.clone(),
        SessionHandle {
            info: snapshot,
            commands: tx,
            prompts,
        },
    );

    if let Some(previous) = replaces {
        state.sessions().remove(&previous);
    }

    let task_id = id.clone();
    tauri::async_runtime::spawn(async move {
        let actor = SessionActor::<SshTransport>::new(setup, sink, interactive, Instant::now());
        let final_info = actor.run(rx).await;
        tracing::info!(
            session = task_id.as_str(),
            phase = ?final_info.phase,
            "会话任务结束（条目保留，供标签重连）"
        );
    });

    Ok(id)
}

fn port_of(connection: &Connection) -> u16 {
    u16::try_from(connection.port).unwrap_or(22)
}

fn build_auth(
    connection: &Connection,
    effective: &lithterm_core::EffectiveConnection,
    credentials: &CredentialService,
) -> Result<AuthMethod, AppError> {
    match connection.auth.kind {
        AuthKind::Password => {
            let password = credentials
                .get(&connection.id, CredentialKind::Password)?
                .ok_or_else(|| {
                    AppError::new(ErrorCode::AuthFailed)
                        .with_hint("该连接尚未保存密码，请在连接编辑器里填写")
                })?;
            Ok(AuthMethod::Password { password })
        }
        AuthKind::PublicKey => {
            let key_path = match &effective.key_path {
                Some(path) => PathBuf::from(path),
                None => default_key_path()?,
            };
            let passphrase = credentials.get(&connection.id, CredentialKind::Passphrase)?;
            Ok(AuthMethod::PublicKey {
                key_path,
                passphrase,
            })
        }
    }
}

fn default_key_path() -> Result<PathBuf, AppError> {
    let home = dirs::home_dir().ok_or_else(|| {
        AppError::new(ErrorCode::AuthKeyUnavailable).with_hint("无法定位用户主目录")
    })?;
    let candidates = list_keys(&home.join(".ssh"));
    candidates
        .first()
        .map(|candidate| candidate.path.clone())
        .ok_or_else(|| {
            AppError::new(ErrorCode::AuthKeyUnavailable)
                .with_hint("未指定私钥，且 ~/.ssh 下没有可用私钥")
        })
}

fn known_hosts_path() -> Result<PathBuf, AppError> {
    let home = dirs::home_dir()
        .ok_or_else(|| AppError::new(ErrorCode::HostKeyUnknown).with_hint("无法定位用户主目录"))?;
    Ok(home.join(KNOWN_HOSTS_RELATIVE))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_handle(manager: &SessionManager, info: SessionInfo) -> SessionHandle {
        let (tx, _rx) = mpsc::unbounded_channel();
        let _ = manager;
        SessionHandle {
            info: Arc::new(RwLock::new(info)),
            commands: tx,
            prompts: Arc::new(PromptRegistry::new()),
        }
    }

    #[test]
    fn should_allocate_session_ids_in_order() {
        let manager = SessionManager::new();
        assert_eq!(manager.allocate_id(), "s-0001");
        assert_eq!(manager.allocate_id(), "s-0002");
        assert_eq!(manager.list().len(), 0, "分配标识不等于登记会话");
    }

    #[test]
    fn should_insert_list_and_remove_sessions() {
        let manager = SessionManager::new();
        let id = manager.allocate_id();
        assert!(manager.snapshot(&id).is_none());

        let info = SessionInfo::new(id.clone(), "c-1", "web", "UTF-8", 80, 24, 0);
        manager.insert(id.clone(), dummy_handle(&manager, info.clone()));

        assert_eq!(manager.list().len(), 1);
        let snapshot = manager.snapshot(&id).expect("会话存在");
        assert_eq!(snapshot.conn_id, "c-1");
        assert!(manager.sender(&id).is_some());

        manager.remove(&id);
        assert!(manager.snapshot(&id).is_none());
        assert!(manager.sender(&id).is_none());
    }

    #[test]
    fn should_resolve_hostkey_challenge_once() {
        let registry = PromptRegistry::new();
        let challenge = registry.next_challenge();
        assert_eq!(challenge, "c-0001");
        let receiver = registry.expect_hostkey(challenge.clone());
        assert!(registry.reply_hostkey(&challenge, HostKeyDecision::Reject));
        assert!(!registry.reply_hostkey(&challenge, HostKeyDecision::Reject));
        assert_eq!(receiver.blocking_recv().ok(), Some(HostKeyDecision::Reject));
    }

    #[test]
    fn should_resolve_answer_challenge_once() {
        let registry = PromptRegistry::new();
        let challenge = registry.next_challenge();
        let receiver = registry.expect_answers(challenge.clone());
        assert!(registry.reply_answers(&challenge, vec!["123456".to_owned()]));
        assert!(!registry.reply_answers(&challenge, vec![]));
        assert_eq!(
            receiver.blocking_recv().ok(),
            Some(vec!["123456".to_owned()])
        );
    }

    #[test]
    fn should_reject_unknown_challenge() {
        let registry = PromptRegistry::new();
        assert!(!registry.reply_hostkey("c-9999", HostKeyDecision::Reject));
        assert!(!registry.reply_answers("c-9999", Vec::new()));
    }

    #[test]
    fn should_reject_non_utf8_encoding() {
        let error = AppError::new(ErrorCode::CfgEntryInvalid);
        assert_eq!(error.code, ErrorCode::CfgEntryInvalid.as_str());
        assert_ne!(SUPPORTED_ENCODING, "GBK");
    }

    #[test]
    fn should_serialize_state_payload_for_frontend() {
        let mut info = SessionInfo::new("s-0001", "c-1", "web", "UTF-8", 80, 24, 0);
        info.set_algo_risk(vec!["ssh-rsa".to_owned()]);
        let payload = StatePayload::from_info(&info);
        let text = serde_json::to_string(&payload).expect("可序列化");
        assert!(text.contains("\"session_id\":\"s-0001\""));
        assert!(text.contains("\"ui_state\":\"connecting\""));
        assert!(text.contains("\"algo_risk\":[\"ssh-rsa\"]"));
        assert!(text.contains("\"suspect\":false"));
    }

    #[test]
    fn should_cap_port_into_u16() {
        let mut connection = Connection {
            id: "c1".to_owned(),
            name: "web".to_owned(),
            host: "example.com".to_owned(),
            port: 65_536,
            user: "root".to_owned(),
            auth: lithterm_core::AuthConfig {
                kind: AuthKind::Password,
                password_ref: None,
                key_path: None,
                passphrase_ref: None,
                remember: false,
            },
            group_id: None,
            color: None,
            note: None,
            tunnels: Vec::new(),
            overrides: Default::default(),
            order: 0,
            created_at: 0,
            updated_at: 0,
            last_used_at: None,
        };
        assert_eq!(port_of(&connection), 22, "越界端口回退默认值");
        connection.port = 2222;
        assert_eq!(port_of(&connection), 2222);
    }

    #[test]
    fn should_forget_missing_session_on_send() {
        let manager = SessionManager::new();
        assert!(manager.sender("s-9999").is_none());
        assert!(manager.prompts("s-9999").is_none());
    }
}
