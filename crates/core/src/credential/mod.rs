//! 凭据服务（CMP-012）。
//!
//! Ref: DD-0001 4.1.6「凭据服务」、5.1 API-045 至 API-047、TP-007/TP-008
//!
//! 配置里只存引用，密文只经过内存与钥匙串。本轮没有接入系统钥匙串后端，
//! 默认使用 4.1.6 第 4 条的降级实现：密码只保存在进程内存，退出即忘。

pub mod fallback;
pub mod vault;

use std::sync::Mutex;

use crate::config::model::CredentialKind;
use crate::error::{AppError, ErrorCode};

pub use fallback::MemoryVault;
pub use vault::Vault;

/// 凭据服务：在 `Vault` 之上补补偿队列与降级语义。
pub struct CredentialService {
    vault: Box<dyn Vault>,
    /// 删除失败的条目，下次启动重试；内存后端不会失败，队列用于接入钥匙串后复用
    pending: Mutex<Vec<(String, CredentialKind)>>,
}

impl CredentialService {
    /// 用指定后端构造。
    pub fn with_vault(vault: impl Vault + 'static) -> Self {
        Self {
            vault: Box::new(vault),
            pending: Mutex::new(Vec::new()),
        }
    }

    /// 默认构造：内存降级后端。
    pub fn degraded() -> Self {
        Self::with_vault(MemoryVault::default())
    }

    /// 后端是否是持久化的系统钥匙串。为假时界面提示「本次运行有效」。
    pub fn is_persistent(&self) -> bool {
        self.vault.is_available()
    }

    /// 保存密文。
    pub fn store(
        &self,
        connection_id: &str,
        kind: CredentialKind,
        secret: &str,
    ) -> Result<(), AppError> {
        if secret.trim().is_empty() {
            return Err(AppError::new(ErrorCode::CredWriteFailed)
                .with_message("密码不能为空")
                .with_hint_ref("conn.auth.password"));
        }
        self.vault.store(connection_id, kind, secret)
    }

    /// 查询是否存在，不读密文。
    pub fn exists(&self, connection_id: &str, kind: CredentialKind) -> Result<bool, AppError> {
        self.vault.exists(connection_id, kind)
    }

    /// 读取密文；调用方负责尽快丢弃。
    pub fn get(
        &self,
        connection_id: &str,
        kind: CredentialKind,
    ) -> Result<Option<String>, AppError> {
        self.vault.get(connection_id, kind)
    }

    /// 删除密文；条目不存在视为成功。
    pub fn delete(&self, connection_id: &str, kind: CredentialKind) -> Result<(), AppError> {
        self.vault.delete(connection_id, kind)
    }

    /// 删除密文，失败时进补偿队列并返回 `E-CRED-003`。
    pub fn delete_with_compensation(
        &self,
        connection_id: &str,
        kind: CredentialKind,
    ) -> Result<(), AppError> {
        match self.vault.delete(connection_id, kind) {
            Ok(()) => Ok(()),
            Err(error) => {
                tracing::warn!(
                    connection_id,
                    ?kind,
                    detail = error.detail.as_deref().unwrap_or_default(),
                    "删除凭据失败，已进补偿队列"
                );
                lock_pending(&self.pending).push((connection_id.to_owned(), kind));
                Err(AppError::new(ErrorCode::CredDeleteFailed)
                    .with_message("连接已删除，但凭据条目未能清除")
                    .with_hint("下次启动会自动重试"))
            }
        }
    }

    /// 重试补偿队列里未完成的删除，返回成功条数。
    pub fn flush_pending(&self) -> usize {
        let pending = {
            let mut queue = lock_pending(&self.pending);
            std::mem::take(&mut *queue)
        };
        let mut done = 0usize;
        for (connection_id, kind) in pending {
            match self.vault.delete(&connection_id, kind) {
                Ok(()) => done += 1,
                Err(error) => {
                    tracing::warn!(
                        connection_id,
                        ?kind,
                        detail = error.detail.as_deref().unwrap_or_default(),
                        "补偿删除凭据仍然失败，留待下次启动"
                    );
                    lock_pending(&self.pending).push((connection_id, kind));
                }
            }
        }
        done
    }
}

fn lock_pending(
    pending: &Mutex<Vec<(String, CredentialKind)>>,
) -> std::sync::MutexGuard<'_, Vec<(String, CredentialKind)>> {
    pending
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    #[test]
    fn should_store_read_and_delete() {
        let service = CredentialService::degraded();
        assert!(!service.is_persistent(), "内存后端不是持久化后端");
        assert!(!service
            .exists("c1", CredentialKind::Password)
            .expect("查询"));
        service
            .store("c1", CredentialKind::Password, "secret")
            .expect("保存");
        assert!(service
            .exists("c1", CredentialKind::Password)
            .expect("查询"));
        assert_eq!(
            service.get("c1", CredentialKind::Password).expect("读取"),
            Some("secret".to_owned())
        );
        service
            .delete("c1", CredentialKind::Password)
            .expect("删除");
        assert!(!service
            .exists("c1", CredentialKind::Password)
            .expect("查询"));
        assert!(service.delete("c1", CredentialKind::Password).is_ok());
    }

    #[test]
    fn should_reject_empty_secret() {
        let service = CredentialService::degraded();
        assert!(service
            .store("c1", CredentialKind::Password, "   ")
            .is_err());
    }

    struct FlakyVault {
        failing: std::sync::Arc<AtomicBool>,
    }

    impl Vault for FlakyVault {
        fn is_available(&self) -> bool {
            true
        }

        fn store(
            &self,
            _connection_id: &str,
            _kind: CredentialKind,
            _secret: &str,
        ) -> Result<(), AppError> {
            Ok(())
        }

        fn exists(&self, _connection_id: &str, _kind: CredentialKind) -> Result<bool, AppError> {
            Ok(true)
        }

        fn get(
            &self,
            _connection_id: &str,
            _kind: CredentialKind,
        ) -> Result<Option<String>, AppError> {
            Ok(None)
        }

        fn delete(&self, _connection_id: &str, _kind: CredentialKind) -> Result<(), AppError> {
            if self.failing.load(Ordering::SeqCst) {
                Err(AppError::new(ErrorCode::CredDeleteFailed))
            } else {
                Ok(())
            }
        }
    }

    #[test]
    fn should_queue_and_retry_when_delete_fails() {
        let flag = std::sync::Arc::new(AtomicBool::new(true));
        let service = CredentialService::with_vault(FlakyVault {
            failing: std::sync::Arc::clone(&flag),
        });
        let error = service
            .delete_with_compensation("c1", CredentialKind::Password)
            .expect_err("首次删除应失败");
        assert_eq!(error.code, "E-CRED-003");
        assert_eq!(service.flush_pending(), 0, "仍然失败时留在队列");

        flag.store(false, Ordering::SeqCst);
        assert_eq!(service.flush_pending(), 1, "恢复后补偿应成功");
        assert_eq!(service.flush_pending(), 0, "队列已清空");
    }
}
