//! 单实例互斥与命令行参数白名单。
//!
//! Ref: TASK-0004 / ARCH-0001 4.3「实例模型与配置隔离」、DD-0001 4.2.1 启动顺序第 3 步
//!
//! 单实例的范围是「一个数据目录」而不是 bundle identifier：Windows 用命名互斥体
//! `Local\lithterm.<数据目录路径 SHA-256 前 16 位>`，其它平台在数据目录内对
//! `.instance.lock` 加排他 `flock`。同一目录只允许一个写者，避免两份进程并发写同一份配置。
//!
//! 参数转交（把 `--open-connection` 交给已在运行的实例）随 S3 的连接打开链路接入，
//! 本切片只有互斥与参数解析。

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use lithterm_core::AppError;

/// 参数转交用的端点名，与互斥体名同源，供后续版本使用。
pub const IPC_ENDPOINT_FILE: &str = ".ipc.sock";

/// 命令行参数白名单。只认三种，其余忽略并记 debug 日志。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CliArgs {
    /// `--config-dir <路径>`：测试隔离与同机多实例调试，覆盖其余目录规则
    pub config_dir: Option<PathBuf>,
    /// `--open-connection <连接标识>`：要求已有实例打开该连接
    pub open_connection: Option<String>,
    /// `--new-window`：要求已有实例新建窗口
    pub new_window: bool,
    /// 被忽略的参数，只用于日志
    pub ignored: Vec<String>,
}

impl CliArgs {
    /// 解析参数（不含程序名）。重复出现的参数只取第一次。
    pub fn parse<I, S>(args: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<OsString>,
    {
        let mut parsed = CliArgs::default();
        let mut current = args.into_iter().map(Into::into);
        while let Some(arg) = current.next() {
            match arg.to_str() {
                Some("--config-dir") if parsed.config_dir.is_none() => {
                    match current.next().and_then(|value| value.into_string().ok()) {
                        Some(value) => parsed.config_dir = Some(PathBuf::from(value)),
                        None => parsed.ignored.push("--config-dir 缺少路径".to_owned()),
                    }
                }
                Some("--open-connection") if parsed.open_connection.is_none() => {
                    match current.next().and_then(|value| value.into_string().ok()) {
                        Some(value) => parsed.open_connection = Some(value),
                        None => parsed.ignored.push("--open-connection 缺少标识".to_owned()),
                    }
                }
                Some("--new-window") if !parsed.new_window => parsed.new_window = true,
                _ => parsed.ignored.push(arg.to_string_lossy().into_owned()),
            }
        }
        parsed
    }
}

/// 互斥体 / 锁文件的名称。同一数据目录必须得到同一名称，不同目录必须不同。
pub fn instance_key(config_dir: &Path) -> String {
    use sha2::{Digest, Sha256};

    let normalized = config_dir
        .canonicalize()
        .unwrap_or_else(|_| config_dir.to_path_buf())
        .to_string_lossy()
        .to_lowercase();
    let digest = Sha256::digest(normalized.as_bytes());
    let mut key = String::with_capacity(16);
    for byte in digest.iter().take(8) {
        key.push_str(&format!("{byte:02x}"));
    }
    key
}

/// 互斥体全名（Windows）或锁文件路径（其它平台）的语义名，供日志使用。
pub fn instance_resource(config_dir: &Path) -> String {
    format!("{}{}", resource_prefix(), instance_key(config_dir))
}

fn resource_prefix() -> &'static str {
    if cfg!(windows) {
        "Local\\lithterm."
    } else {
        "lithterm."
    }
}

/// 获取结果。
pub enum AcquireOutcome {
    /// 拿到锁；守卫在进程生命周期内必须存活
    Acquired(InstanceGuard),
    /// 同一数据目录已有实例在运行
    AlreadyRunning,
}

pub use imp::InstanceGuard;

/// 取锁。失败只可能是环境问题（目录不可写、句柄创建失败）。
pub fn acquire(config_dir: &Path) -> Result<AcquireOutcome, AppError> {
    imp::acquire(config_dir)
}

#[cfg(windows)]
mod imp {
    use std::path::Path;

    use lithterm_core::{AppError, ErrorCode};
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS};
    use windows_sys::Win32::System::Threading::CreateMutexW;

    use super::{instance_resource, AcquireOutcome};

    /// 命名互斥体的持有者；Drop 时关闭句柄并释放互斥。
    pub struct InstanceGuard {
        // 保存为 usize 而不是 HANDLE，避免为裸指针类型手写 Send / Sync。
        handle: usize,
    }

    impl Drop for InstanceGuard {
        fn drop(&mut self) {
            if self.handle != 0 {
                // SAFETY: 句柄由 CreateMutexW 返回，且仅在本结构 Drop 时关闭一次。
                unsafe { CloseHandle(self.handle as *mut core::ffi::c_void) };
            }
        }
    }

    pub fn acquire(config_dir: &Path) -> Result<AcquireOutcome, AppError> {
        let name = instance_resource(config_dir);
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();

        // SAFETY: wide 是以 NUL 结尾的合法 UTF-16 序列；属性与初始所有权都传默认值。
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, wide.as_ptr()) };
        if handle.is_null() {
            return Err(AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("CreateMutexW 失败：{name}")));
        }

        // SAFETY: 句柄刚由 CreateMutexW 成功返回，读取最后错误码不会失效。
        let already_exists = unsafe { GetLastError() } == ERROR_ALREADY_EXISTS;
        if already_exists {
            // SAFETY: 该句柄不再使用，立即关闭；后续不访问。
            unsafe { CloseHandle(handle) };
            return Ok(AcquireOutcome::AlreadyRunning);
        }

        Ok(AcquireOutcome::Acquired(InstanceGuard {
            handle: handle as usize,
        }))
    }
}

#[cfg(unix)]
mod imp {
    use std::fs::{File, OpenOptions};
    use std::os::unix::io::AsRawFd;
    use std::path::Path;

    use lithterm_core::{AppError, ErrorCode};

    use super::AcquireOutcome;

    /// 锁文件的持有者；Drop 时关闭 fd 并释放 flock。
    pub struct InstanceGuard {
        _file: File,
    }

    pub fn acquire(config_dir: &Path) -> Result<AcquireOutcome, AppError> {
        let path = config_dir.join(".instance.lock");
        let file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(false)
            .open(&path)
            .map_err(|error| {
                AppError::new(ErrorCode::PlatDataDirNotWritable)
                    .with_detail(format!("打开 {} 失败：{error}", path.display()))
            })?;

        // SAFETY: fd 有效且活到本结构 Drop；flock 的排他锁随 fd 关闭自动释放。
        let result = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if result != 0 {
            return Ok(AcquireOutcome::AlreadyRunning);
        }

        Ok(AcquireOutcome::Acquired(InstanceGuard { _file: file }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_parse_three_known_flags_when_given() {
        let args = CliArgs::parse([
            "--config-dir",
            "D:/tmp/lithterm-test",
            "--open-connection",
            "conn-1",
            "--new-window",
        ]);

        assert_eq!(args.config_dir, Some(PathBuf::from("D:/tmp/lithterm-test")));
        assert_eq!(args.open_connection.as_deref(), Some("conn-1"));
        assert!(args.new_window);
        assert!(args.ignored.is_empty());
    }

    #[test]
    fn should_keep_first_value_and_record_rest_when_flag_repeats() {
        let args = CliArgs::parse(["--new-window", "--new-window", "--verbose"]);

        assert!(args.new_window);
        assert_eq!(
            args.ignored,
            vec!["--new-window".to_owned(), "--verbose".to_owned()]
        );
    }

    #[test]
    fn should_produce_sixteen_hex_chars_when_key_is_derived() {
        let key = instance_key(Path::new("D:/tmp/lithterm-test"));
        assert_eq!(key.len(), 16);
        assert!(key.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn should_differ_when_data_dirs_differ() {
        let left = instance_key(Path::new("D:/tmp/lithterm-a"));
        let right = instance_key(Path::new("D:/tmp/lithterm-b"));
        assert_ne!(left, right);
    }

    #[test]
    fn should_report_already_running_when_same_dir_is_acquired_twice() {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let first = acquire(dir.path()).expect("首次取锁必须成功");
        assert!(matches!(first, AcquireOutcome::Acquired(_)));

        let second = acquire(dir.path()).expect("第二次取锁不得报错");
        assert!(
            matches!(second, AcquireOutcome::AlreadyRunning),
            "同一数据目录的第二次取锁必须判定为已有实例"
        );
    }
}
