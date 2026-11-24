//! 日志：滚动 5 个文件、每个 2MB、总量 10MB，落在「日志根」。
//!
//! Ref: TASK-0004 / DD-0001 4.2.1 启动顺序第 4 步、6.2 的 `log.level` 与 `log.max_total_mb`
//!
//! 文件名遵循 DD 的命名规则 `lithterm-<YYYYMMDD>.log`；滚动产生的历史文件用
//! `lithterm-<YYYYMMDD>.<序号>.log`，序号越大越旧。滚动按大小触发：写满上限先关句柄
//! 再改名——Windows 上重命名已打开的文件会失败，必须先释放。

use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Arc, Mutex};

use lithterm_core::{AppError, ErrorCode};
use time::OffsetDateTime;
use tracing_subscriber::fmt::MakeWriter;

/// 单个日志文件上限（2MB）
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
/// 保留文件数；与上限相乘即总量 10MB
const KEEP_FILES: usize = 5;
/// 无法解析日志级别时使用的级别
const FALLBACK_LEVEL: tracing::Level = tracing::Level::INFO;

/// 滚动策略。测试用小上限验证滚动，生产用默认值。
#[derive(Debug, Clone, Copy)]
pub struct RotationPolicy {
    /// 单文件字节上限
    pub max_bytes: u64,
    /// 保留文件数，至少 2
    pub keep: usize,
}

impl RotationPolicy {
    /// 生产默认策略：2MB × 5 个文件
    pub const DEFAULT: Self = Self {
        max_bytes: MAX_FILE_BYTES,
        keep: KEEP_FILES,
    };

    fn normalized_keep(&self) -> usize {
        self.keep.max(2)
    }
}

/// 初始化全局日志订阅。重复初始化返回错误，调用方只应调用一次。
pub fn init(log_dir: &Path, level: &str) -> Result<(), AppError> {
    let appender = FileAppender::open(log_dir, RotationPolicy::DEFAULT)?;
    let level = tracing::Level::from_str(level).unwrap_or(FALLBACK_LEVEL);

    tracing_subscriber::fmt()
        .with_writer(appender)
        .with_ansi(false)
        .with_target(true)
        .with_max_level(level)
        .try_init()
        .map_err(|error| {
            AppError::new(ErrorCode::IntlInvariantBroken)
                .with_detail(format!("日志订阅初始化失败：{error}"))
        })
}

/// 按天命名的当前日志文件路径。
pub fn log_file_path(log_dir: &Path, stamp: &str) -> PathBuf {
    log_dir.join(format!("lithterm-{stamp}.log"))
}

/// 今日日期戳 `YYYYMMDD`；本地时区不可得时退回 UTC。
fn today_stamp() -> String {
    let now = OffsetDateTime::now_local().unwrap_or_else(|_| OffsetDateTime::now_utc());
    let date = now.date();
    format!(
        "{:04}{:02}{:02}",
        date.year(),
        u8::from(date.month()),
        date.day()
    )
}

/// 可克隆的日志写入端；每次写事件加锁后写当前文件。
#[derive(Clone)]
struct FileAppender {
    inner: Arc<Mutex<RotatingFile>>,
}

impl FileAppender {
    fn open(log_dir: &Path, policy: RotationPolicy) -> Result<Self, AppError> {
        let rotating = RotatingFile::open(log_dir, today_stamp(), policy)?;
        Ok(Self {
            inner: Arc::new(Mutex::new(rotating)),
        })
    }
}

impl Write for FileAppender {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let mut file = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("日志锁已中毒"))?;
        file.write(buf)
    }

    fn flush(&mut self) -> io::Result<()> {
        let mut file = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("日志锁已中毒"))?;
        file.flush()
    }
}

impl<'a> MakeWriter<'a> for FileAppender {
    type Writer = Self;

    fn make_writer(&'a self) -> Self::Writer {
        self.clone()
    }
}

struct RotatingFile {
    log_dir: PathBuf,
    stamp: String,
    policy: RotationPolicy,
    file: Option<File>,
    written: u64,
}

impl RotatingFile {
    fn open(log_dir: &Path, stamp: String, policy: RotationPolicy) -> Result<Self, AppError> {
        let path = log_file_path(log_dir, &stamp);
        let file = open_append(&path).map_err(|error| {
            AppError::new(ErrorCode::PlatDataDirNotWritable)
                .with_detail(format!("打开日志文件 {} 失败：{error}", path.display()))
        })?;
        let written = file.metadata().map(|meta| meta.len()).unwrap_or(0);
        Ok(Self {
            log_dir: log_dir.to_path_buf(),
            stamp,
            policy,
            file: Some(file),
            written,
        })
    }

    fn current_path(&self) -> PathBuf {
        log_file_path(&self.log_dir, &self.stamp)
    }

    fn archived_path(&self, index: usize) -> PathBuf {
        self.log_dir
            .join(format!("lithterm-{}.{index}.log", self.stamp))
    }

    fn rotate(&mut self) -> io::Result<()> {
        self.file = None; // 先释放句柄：Windows 上无法重命名打开中的文件

        let keep = self.policy.normalized_keep();
        let oldest = self.archived_path(keep - 1);
        if oldest.exists() {
            std::fs::remove_file(&oldest)?;
        }
        for index in (1..keep.saturating_sub(1)).rev() {
            let from = self.archived_path(index);
            if from.exists() {
                std::fs::rename(&from, self.archived_path(index + 1))?;
            }
        }
        let current = self.current_path();
        if current.exists() {
            std::fs::rename(&current, self.archived_path(1))?;
        }

        self.file = Some(open_append(&current)?);
        self.written = 0;
        Ok(())
    }

    fn ensure_open(&mut self) -> io::Result<&mut File> {
        if self.file.is_none() {
            let path = self.current_path();
            self.file = Some(open_append(&path)?);
        }
        self.file
            .as_mut()
            .ok_or_else(|| io::Error::other("日志句柄未打开"))
    }
}

impl Write for RotatingFile {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let incoming = u64::try_from(buf.len()).unwrap_or(u64::MAX);
        if self.written > 0 && self.written.saturating_add(incoming) > self.policy.max_bytes {
            self.rotate()?;
        }
        let written = self.ensure_open()?.write(buf)?;
        self.written = self.written.saturating_add(written as u64);
        Ok(written)
    }

    fn flush(&mut self) -> io::Result<()> {
        match self.file.as_mut() {
            Some(file) => file.flush(),
            None => Ok(()),
        }
    }
}

fn open_append(path: &Path) -> io::Result<File> {
    OpenOptions::new().create(true).append(true).open(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy(max_bytes: u64, keep: usize) -> RotationPolicy {
        RotationPolicy { max_bytes, keep }
    }

    #[test]
    fn should_name_log_file_with_local_date_stamp() {
        let path = log_file_path(Path::new("logs"), "20261123");
        assert_eq!(
            path.file_name().and_then(|name| name.to_str()),
            Some("lithterm-20261123.log")
        );
    }

    #[test]
    fn should_produce_eight_digit_stamp_when_formatted() {
        let stamp = today_stamp();
        assert_eq!(stamp.len(), 8, "日期戳必须是 YYYYMMDD");
        assert!(stamp.chars().all(|c| c.is_ascii_digit()));
    }

    #[test]
    fn should_rotate_into_archived_file_when_limit_is_reached() {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let mut file = RotatingFile::open(dir.path(), "20261123".to_owned(), policy(64, 3))
            .expect("日志文件必须可创建");

        for _ in 0..6 {
            file.write_all(&[b'x'; 40]).expect("写入必须成功");
        }
        file.flush().expect("刷新必须成功");

        assert!(file.current_path().exists(), "当前文件必须存在");
        assert!(file.archived_path(1).exists(), "超限后必须产生归档文件");
        assert!(!file.archived_path(3).exists(), "归档数量不得超过 keep - 1");
    }

    #[test]
    fn should_keep_at_most_keep_files_when_writing_forever() {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let mut file = RotatingFile::open(dir.path(), "20261123".to_owned(), policy(32, 3))
            .expect("日志文件必须可创建");

        for _ in 0..40 {
            file.write_all(&[b'y'; 24]).expect("写入必须成功");
        }
        file.flush().expect("刷新必须成功");

        let count = std::fs::read_dir(dir.path())
            .expect("临时目录必须可读")
            .filter_map(Result::ok)
            .count();
        assert_eq!(count, 3, "日志文件总数必须等于 keep");
    }

    #[test]
    fn should_append_when_file_already_exists() {
        let dir = tempfile::tempdir().expect("临时目录必须可创建");
        let mut first = RotatingFile::open(dir.path(), "20261123".to_owned(), policy(1024, 3))
            .expect("日志文件必须可创建");
        first.write_all(b"first\n").expect("写入必须成功");
        first.flush().expect("刷新必须成功");

        let mut second = RotatingFile::open(dir.path(), "20261123".to_owned(), policy(1024, 3))
            .expect("日志文件必须可重开");
        second.write_all(b"second\n").expect("追加必须成功");
        second.flush().expect("刷新必须成功");

        let content = std::fs::read_to_string(second.current_path()).expect("日志必须可读");
        assert_eq!(content, "first\nsecond\n", "重开后必须追加而不是截断");
    }
}
