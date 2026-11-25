//! 三类 SSH 认证（CMP-008）。
//!
//! Ref: TASK-0006 / FR-007、FR-009、FR-011、FR-055、DD-0001 4.1.2「认证」第 4 条、「边界与错误」
//!
//! 密码与私钥由配置指定；keyboard-interactive 由服务端在会话中发起，提示原文交给
//! 界面，每轮提交一次应答。等待用户应答的时长不计入认证超时，只有与服务端交互的
//! 每一轮受 `round_timeout` 约束。

use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use russh::client;
use russh::client::{AuthResult, KeyboardInteractiveAuthResponse};
use russh::keys::{self, HashAlg, PrivateKey, PrivateKeyWithHashAlg};
use russh::{MethodKind, MethodSet};

use super::handler::{classify, ClientHandler};
use crate::error::{AppError, ErrorCode};

/// 单轮交互的最大轮次，超出按认证失败处理，避免服务端异常时无限提问。
const MAX_INTERACTIVE_ROUNDS: usize = 8;

/// Unix 私钥允许的最大权限位以外部分：组与其他位必须为空。
#[cfg(unix)]
const FORBIDDEN_MODE_BITS: u32 = 0o077;

/// 私钥权限的展示掩码。
#[cfg(unix)]
const MODE_MASK: u32 = 0o777;

/// 一次认证的凭据来源。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AuthMethod {
    /// 密码认证
    Password {
        /// 明文口令，只在本次调用内使用
        password: String,
    },
    /// 公钥认证
    PublicKey {
        /// 私钥文件路径
        key_path: PathBuf,
        /// 私钥口令；未加密时为 `None`
        passphrase: Option<String>,
    },
}

/// 认证实际使用的方式，写入会话快照与日志。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuthOutcome {
    /// 密码
    Password,
    /// 公钥
    PublicKey,
    /// keyboard-interactive
    KeyboardInteractive,
}

/// 一轮质询里的单个提示。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PromptItem {
    /// 提示原文，原样展示
    pub text: String,
    /// 为假表示不回显（如动态码、口令）
    pub echo: bool,
}

/// 交给界面的质询请求。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PromptRequest {
    /// 质询名称，通常是「PAM」之类的短标签
    pub name: String,
    /// 说明文字
    pub instructions: String,
    /// 本轮提示，按顺序逐个填写
    pub prompts: Vec<PromptItem>,
}

/// `InteractivePrompt::answer` 返回的装箱 future。
pub type AnswerFuture<'a> =
    Pin<Box<dyn Future<Output = Result<Vec<String>, AppError>> + Send + 'a>>;

/// 质询应答的承接方，由会话引擎实现：把提示交给界面并等待用户填写。
pub trait InteractivePrompt: Send + Sync {
    /// 返回与 `request.prompts` 一一对应的应答；顺序与个数由实现方保证。
    fn answer(&self, request: PromptRequest) -> AnswerFuture<'_>;
}

/// 读取私钥并检查权限。
///
/// 权限过宽、文件不可读或需要口令而默认不提供时返回 `E-AUTH-002`；提供口令但解密
/// 失败时返回 `E-AUTH-003`。
pub fn load_private_key(path: &Path, passphrase: Option<&str>) -> Result<PrivateKey, AppError> {
    check_key_permissions(path)?;
    keys::load_secret_key(path, passphrase).map_err(|error| match passphrase {
        Some(_) => AppError::new(ErrorCode::AuthPassphraseWrong)
            .with_hint("私钥口令不正确，或该私钥格式不受支持")
            .with_detail(error.to_string()),
        None => AppError::new(ErrorCode::AuthKeyUnavailable)
            .with_hint("私钥不可用：文件损坏、格式不支持或需要口令")
            .with_detail(error.to_string()),
    })
}

/// 检查私钥文件权限。
///
/// Unix 检查组与其他位；Windows 的 ACL 细查未实现，只确认文件存在，登记为已知限制。
fn check_key_permissions(path: &Path) -> Result<(), AppError> {
    let metadata = std::fs::metadata(path).map_err(|error| {
        AppError::new(ErrorCode::AuthKeyUnavailable)
            .with_hint("私钥文件不存在或不可读")
            .with_detail(format!("{}：{error}", path.display()))
    })?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = metadata.permissions().mode();
        let leaked = mode & FORBIDDEN_MODE_BITS;
        if leaked != 0 {
            return Err(AppError::new(ErrorCode::AuthKeyUnavailable)
                .with_hint("私钥权限过宽，请先执行 chmod 600 <私钥路径>")
                .with_detail(format!(
                    "{} 的权限为 {:o}",
                    path.display(),
                    mode & MODE_MASK
                )));
        }
    }

    #[cfg(not(unix))]
    {
        tracing::debug!(
            path = %path.display(),
            readable = metadata.is_file(),
            "Windows 下的私钥 ACL 未检查"
        );
    }

    Ok(())
}

/// 执行一次认证。
///
/// 先按配置的方式尝试；服务端建议改用 keyboard-interactive 且提供了 `interactive`
/// 时接着走质询流程。成功返回使用的方式，失败返回对应错误码。
pub(crate) async fn authenticate(
    handle: &mut client::Handle<ClientHandler>,
    user: &str,
    method: AuthMethod,
    interactive: Option<&dyn InteractivePrompt>,
    round_timeout: Duration,
    prompt_timeout: Duration,
) -> Result<AuthOutcome, AppError> {
    let attempted = match &method {
        AuthMethod::Password { .. } => AuthOutcome::Password,
        AuthMethod::PublicKey { .. } => AuthOutcome::PublicKey,
    };

    let result = match method {
        AuthMethod::Password { password } => {
            let round = handle.authenticate_password(user, password);
            await_auth_round(round, round_timeout).await?
        }
        AuthMethod::PublicKey {
            key_path,
            passphrase,
        } => {
            let key = load_private_key(&key_path, passphrase.as_deref())?;
            let hash_alg = rsa_hash_alg(&key);
            let key = PrivateKeyWithHashAlg::new(Arc::new(key), hash_alg);
            let round = handle.authenticate_publickey(user, key);
            await_auth_round(round, round_timeout).await?
        }
    };

    match result {
        AuthResult::Success => Ok(attempted),
        AuthResult::Failure {
            remaining_methods, ..
        } => {
            let offers_interactive = remaining_methods.contains(&MethodKind::KeyboardInteractive);
            if offers_interactive {
                if let Some(prompt) = interactive {
                    return authenticate_interactive(
                        handle,
                        user,
                        prompt,
                        round_timeout,
                        prompt_timeout,
                    )
                    .await;
                }
            }
            Err(map_failure(attempted, &remaining_methods))
        }
    }
}

/// RSA 私钥默认用 SHA-256 签名；其它算法忽略该参数。
fn rsa_hash_alg(key: &PrivateKey) -> Option<HashAlg> {
    if key.algorithm().is_rsa() {
        return Some(HashAlg::Sha256);
    }
    None
}

/// 走 keyboard-interactive：每轮把提示交给界面，提交应答后等待下一轮。
async fn authenticate_interactive(
    handle: &mut client::Handle<ClientHandler>,
    user: &str,
    prompt: &dyn InteractivePrompt,
    round_timeout: Duration,
    prompt_timeout: Duration,
) -> Result<AuthOutcome, AppError> {
    let start = handle.authenticate_keyboard_interactive_start(user, None);
    let mut response = await_interactive_round(start, round_timeout).await?;

    for _round in 0..MAX_INTERACTIVE_ROUNDS {
        match response {
            KeyboardInteractiveAuthResponse::Success => {
                return Ok(AuthOutcome::KeyboardInteractive);
            }
            KeyboardInteractiveAuthResponse::Failure {
                remaining_methods, ..
            } => {
                return Err(map_failure(
                    AuthOutcome::KeyboardInteractive,
                    &remaining_methods,
                ));
            }
            KeyboardInteractiveAuthResponse::InfoRequest {
                name,
                instructions,
                prompts,
            } => {
                let items: Vec<PromptItem> = prompts
                    .iter()
                    .map(|item| PromptItem {
                        text: item.prompt.clone(),
                        echo: item.echo,
                    })
                    .collect();
                let request = PromptRequest {
                    name,
                    instructions,
                    prompts: items,
                };
                // 等待用户应答受 `conn.auth_prompt_timeout_s` 约束，超时按认证超时处理。
                let answers =
                    match tokio::time::timeout(prompt_timeout, prompt.answer(request)).await {
                        Err(_) => {
                            return Err(AppError::new(ErrorCode::AuthTimeout)
                                .with_hint("等待质询应答超时，请重新连接"));
                        }
                        Ok(result) => result?,
                    };
                let next = handle.authenticate_keyboard_interactive_respond(answers);
                response = await_interactive_round(next, round_timeout).await?;
            }
        }
    }

    Err(AppError::new(ErrorCode::AuthFailed)
        .with_hint("质询轮次超出上限，请检查服务端配置")
        .with_detail(format!("连续 {MAX_INTERACTIVE_ROUNDS} 轮仍在提问")))
}

/// 给一次认证往返加超时并转换传输层错误。
async fn await_auth_round<F>(round: F, round_timeout: Duration) -> Result<AuthResult, AppError>
where
    F: Future<Output = Result<AuthResult, russh::Error>>,
{
    match tokio::time::timeout(round_timeout, round).await {
        Err(_) => Err(AppError::new(ErrorCode::AuthTimeout)),
        Ok(Err(error)) => Err(classify(&error)),
        Ok(Ok(result)) => Ok(result),
    }
}

/// 给一次质询往返加超时并转换传输层错误。
async fn await_interactive_round<F>(
    round: F,
    round_timeout: Duration,
) -> Result<KeyboardInteractiveAuthResponse, AppError>
where
    F: Future<Output = Result<KeyboardInteractiveAuthResponse, russh::Error>>,
{
    match tokio::time::timeout(round_timeout, round).await {
        Err(_) => Err(AppError::new(ErrorCode::AuthTimeout)),
        Ok(Err(error)) => Err(classify(&error)),
        Ok(Ok(result)) => Ok(result),
    }
}

/// 把服务端拒绝映射成错误码：服务端不再提供该方式算「不支持」，否则算凭据不对。
fn map_failure(attempted: AuthOutcome, remaining: &MethodSet) -> AppError {
    let offered = match attempted {
        AuthOutcome::Password => remaining.contains(&MethodKind::Password),
        AuthOutcome::PublicKey => remaining.contains(&MethodKind::PublicKey),
        AuthOutcome::KeyboardInteractive => remaining.contains(&MethodKind::KeyboardInteractive),
    };
    if !offered {
        return AppError::new(ErrorCode::AuthMethodUnsupported)
            .with_hint("服务端不接受该认证方式，请在连接设置里改用其它方式");
    }
    match attempted {
        // `E-AUTH-003` 专指私钥口令错误（DD 6.1 错误码表），密码错误归 `E-AUTH-001`。
        AuthOutcome::Password => {
            AppError::new(ErrorCode::AuthFailed).with_hint("密码不正确，请重新输入")
        }
        AuthOutcome::PublicKey => AppError::new(ErrorCode::AuthFailed)
            .with_hint("服务端拒绝了该公钥，请确认公钥已加入 authorized_keys"),
        AuthOutcome::KeyboardInteractive => {
            AppError::new(ErrorCode::AuthFailed).with_hint("质询应答未被接受")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_report_key_unavailable_when_file_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let missing = dir.path().join("id_ed25519");
        let error = load_private_key(&missing, None).expect_err("缺失文件必须报错");
        assert_eq!(error.code, ErrorCode::AuthKeyUnavailable.as_str());
    }

    #[test]
    fn should_report_key_unavailable_when_file_is_not_a_key() {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join("id_ed25519");
        std::fs::write(&path, b"not a key").expect("写入测试文件");
        let error = load_private_key(&path, None).expect_err("非私钥必须报错");
        assert_eq!(error.code, ErrorCode::AuthKeyUnavailable.as_str());
    }

    #[cfg(unix)]
    #[test]
    fn should_reject_key_when_group_or_other_bits_are_set() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join("id_ed25519");
        std::fs::write(&path, b"-----BEGIN OPENSSH PRIVATE KEY-----\n").expect("写入测试文件");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).expect("设置权限");
        let error = load_private_key(&path, None).expect_err("权限过宽必须报错");
        assert_eq!(error.code, ErrorCode::AuthKeyUnavailable.as_str());
    }

    #[test]
    fn should_mark_method_unsupported_when_server_drops_it() {
        let remaining = MethodSet::from(&[MethodKind::PublicKey][..]);
        let error = map_failure(AuthOutcome::Password, &remaining);
        assert_eq!(error.code, ErrorCode::AuthMethodUnsupported.as_str());
    }

    #[test]
    fn should_mark_auth_failed_when_password_is_still_offered() {
        let remaining = MethodSet::from(&[MethodKind::Password, MethodKind::PublicKey][..]);
        let error = map_failure(AuthOutcome::Password, &remaining);
        assert_eq!(error.code, ErrorCode::AuthFailed.as_str());
        assert_ne!(
            error.code,
            ErrorCode::AuthPassphraseWrong.as_str(),
            "密码错误不得报私钥口令错误"
        );
    }

    #[test]
    fn should_mark_auth_failed_when_public_key_is_still_offered() {
        let remaining = MethodSet::from(&[MethodKind::PublicKey][..]);
        let error = map_failure(AuthOutcome::PublicKey, &remaining);
        assert_eq!(error.code, ErrorCode::AuthFailed.as_str());
    }
}
