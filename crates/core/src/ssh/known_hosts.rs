//! `known_hosts` 读写与主机密钥判定（CMP-008）。
//!
//! Ref: TASK-0006 / FR-010、DD-0001 4.1.2「主机密钥」第 2 条；5.1 API-089 `ssh_forget_host`
//!
//! 只按 OpenSSH 行语义处理：`[标记] 主机列表 密钥类型 base64 [注释]`。
//! 匹配顺序固定为「`[host]:port` 精确 → 裸主机名 → 通配符 → 哈希主机名」，
//! `@revoked` 命中即阻断且优先于其它结果。
//!
//! 本模块不依赖 russh：密钥以「类型 + base64 串」进出，指纹由上层用
//! `ssh_key` 计算，避免传输层类型泄漏到核心层其它部分。

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use sha1::{Digest, Sha1};

use crate::error::{AppError, ErrorCode};

/// 文件里记录的一条主机密钥。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordedKey {
    /// 密钥类型，如 `ssh-ed25519`
    pub key_type: String,
    /// 密钥主体的 base64
    pub blob: String,
}

impl RecordedKey {
    /// 拼成可直接展示的一行（与文件里 `密钥类型 base64` 一致）。
    pub fn as_line(&self) -> String {
        format!("{} {}", self.key_type, self.blob)
    }
}

/// 主机密钥判定结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostKeyStatus {
    /// 已记录且与本次提供的密钥一致
    Trusted,
    /// 文件里没有该主机的任何记录
    Unknown,
    /// 已记录但密钥不同；携带文件里记录的那一份，供界面展示「旧指纹」
    Changed(RecordedKey),
    /// 命中 `@revoked`，一律阻断
    Revoked,
}

/// 按主机与端口拼出 OpenSSH 的主机字段：非 22 端口写成 `[host]:port`。
pub fn host_spec(host: &str, port: u16) -> String {
    if port == 22 {
        host.to_owned()
    } else {
        format!("[{host}]:{port}")
    }
}

/// 判定主机密钥。
///
/// 文件不存在视为无记录（`Unknown`），不是错误；读取失败返回 `E-FILE-005`，
/// 由调用方决定是否降级为「按未知主机处理」。
pub fn check(
    path: &Path,
    host: &str,
    port: u16,
    key_type: &str,
    blob: &str,
) -> Result<HostKeyStatus, AppError> {
    let Some(text) = read_optional(path)? else {
        return Ok(HostKeyStatus::Unknown);
    };
    let candidates = host_candidates(host, port);

    let mut found: Option<RecordedKey> = None;
    for line in text.lines() {
        let Some(entry) = Entry::parse(line) else {
            continue;
        };
        if !entry.matches_any(&candidates) {
            continue;
        }
        if entry.revoked {
            return Ok(HostKeyStatus::Revoked);
        }
        if entry.key_type == key_type && entry.blob == blob {
            return Ok(HostKeyStatus::Trusted);
        }
        if found.is_none() {
            found = Some(RecordedKey {
                key_type: entry.key_type.to_owned(),
                blob: entry.blob.to_owned(),
            });
        }
    }

    Ok(match found {
        Some(recorded) => HostKeyStatus::Changed(recorded),
        None => HostKeyStatus::Unknown,
    })
}

/// 追加一条标准记录。先读后整体替换，避免半行写入。
///
/// `key_line` 形如 `ssh-ed25519 AAAAC3Nza... comment`，即 `PublicKey::to_openssh()` 的结果。
pub fn learn(path: &Path, host: &str, port: u16, key_line: &str) -> Result<(), AppError> {
    let key_line = key_line.trim();
    if key_line.is_empty() {
        return Err(write_failed(path, "密钥行为空"));
    }
    let mut text = read_optional(path)?.unwrap_or_default();
    if !text.is_empty() && !text.ends_with('\n') {
        text.push('\n');
    }
    text.push_str(&host_spec(host, port));
    text.push(' ');
    text.push_str(key_line);
    text.push('\n');
    write_atomic(path, &text)
}

/// 删除某主机的全部记录（含哈希行），返回删除行数。
///
/// 删除后整个文件原子替换；一行都没命中时不动文件，返回 0。
pub fn forget(path: &Path, host: &str, port: u16) -> Result<usize, AppError> {
    let Some(text) = read_optional(path)? else {
        return Ok(0);
    };
    let candidates = host_candidates(host, port);
    let mut kept = String::with_capacity(text.len());
    let mut removed = 0usize;

    for line in text.lines() {
        match Entry::parse(line) {
            Some(entry) if entry.matches_any(&candidates) => removed += 1,
            _ => {
                kept.push_str(line);
                kept.push('\n');
            }
        }
    }

    if removed == 0 {
        return Ok(0);
    }
    write_atomic(path, &kept)?;
    Ok(removed)
}

/// 某主机在文件里的记录行数，只用于界面提示，不参与判定。
pub fn count(path: &Path, host: &str, port: u16) -> Result<usize, AppError> {
    let Some(text) = read_optional(path)? else {
        return Ok(0);
    };
    let candidates = host_candidates(host, port);
    Ok(text
        .lines()
        .filter_map(Entry::parse)
        .filter(|entry| entry.matches_any(&candidates))
        .count())
}

/// 默认路径：`<dir>/known_hosts`。
pub fn default_path(ssh_dir: &Path) -> PathBuf {
    ssh_dir.join("known_hosts")
}

/// 参与匹配的主机写法，顺序即优先级：`[host]:port` 在前，裸主机名在后。
fn host_candidates(host: &str, port: u16) -> Vec<String> {
    let mut out = Vec::with_capacity(2);
    if port != 22 {
        out.push(format!("[{host}]:{port}"));
    }
    out.push(host.to_owned());
    out
}

struct Entry<'a> {
    hosts: &'a str,
    key_type: &'a str,
    blob: &'a str,
    revoked: bool,
}

impl<'a> Entry<'a> {
    fn parse(line: &'a str) -> Option<Self> {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            return None;
        }
        let mut fields = trimmed.split_whitespace();
        let mut first = fields.next()?;
        let mut revoked = false;
        if first.starts_with('@') {
            // 只关心 @revoked；@cert-authority 等标记按普通记录处理
            revoked = first.eq_ignore_ascii_case("@revoked");
            if !revoked {
                return None;
            }
            first = fields.next()?;
        }
        let key_type = fields.next()?;
        let blob = fields.next()?;
        Some(Self {
            hosts: first,
            key_type,
            blob,
            revoked,
        })
    }

    fn matches_any(&self, candidates: &[String]) -> bool {
        let mut positive = false;
        for pattern in self.hosts.split(',') {
            let pattern = pattern.trim();
            if pattern.is_empty() {
                continue;
            }
            // 排除项优先：任一 `!` 模式命中即整行不适用，与模式书写顺序无关
            if let Some(rest) = pattern.strip_prefix('!') {
                if candidates
                    .iter()
                    .any(|candidate| host_match(rest, candidate))
                {
                    return false;
                }
                continue;
            }
            if candidates
                .iter()
                .any(|candidate| host_match(pattern, candidate))
            {
                positive = true;
            }
        }
        positive
    }
}

/// 单条主机模式匹配：支持 `*`、`?` 与 `|1|salt|hash` 哈希写法。
fn host_match(pattern: &str, host: &str) -> bool {
    if pattern.starts_with("|1|") {
        return hashed_match(pattern, host);
    }
    glob_match(pattern.as_bytes(), host.as_bytes())
}

/// `|1|<base64 salt>|<base64 hmac-sha1(salt, host)>`
fn hashed_match(pattern: &str, host: &str) -> bool {
    let mut parts = pattern.split('|');
    // 空串、`1`、salt、hash
    if parts.next() != Some("") || parts.next() != Some("1") {
        return false;
    }
    let (Some(salt), Some(expected)) = (parts.next(), parts.next()) else {
        return false;
    };
    if parts.next().is_some() {
        return false;
    }
    let (Some(salt), Some(expected)) = (b64_decode(salt), b64_decode(expected)) else {
        return false;
    };
    let digest = hmac_sha1(&salt, host.as_bytes());
    digest.as_slice() == expected.as_slice()
}

/// OpenSSH 通配：`*` 匹配任意长度，`?` 匹配单个字符；大小写不敏感。
fn glob_match(pattern: &[u8], text: &[u8]) -> bool {
    let (mut p, mut t) = (0usize, 0usize);
    let (mut star, mut resume) = (None::<usize>, 0usize);

    while t < text.len() {
        if p < pattern.len() && (pattern[p] == b'?' || eq_ignore_case(pattern[p], text[t])) {
            p += 1;
            t += 1;
        } else if p < pattern.len() && pattern[p] == b'*' {
            star = Some(p);
            resume = t;
            p += 1;
        } else if let Some(at) = star {
            p = at + 1;
            resume += 1;
            t = resume;
        } else {
            return false;
        }
    }
    while p < pattern.len() && pattern[p] == b'*' {
        p += 1;
    }
    p == pattern.len()
}

fn eq_ignore_case(left: u8, right: u8) -> bool {
    left.eq_ignore_ascii_case(&right)
}

fn hmac_sha1(key: &[u8], data: &[u8]) -> [u8; 20] {
    const BLOCK: usize = 64;
    let mut padded = [0u8; BLOCK];
    if key.len() > BLOCK {
        let mut hasher = Sha1::new();
        hasher.update(key);
        let digest = hasher.finalize();
        padded[..20].copy_from_slice(&digest[..]);
    } else {
        padded[..key.len()].copy_from_slice(key);
    }

    let mut inner = Sha1::new();
    let mut outer = Sha1::new();
    let mut ipad = [0x36u8; BLOCK];
    let mut opad = [0x5cu8; BLOCK];
    for (index, byte) in padded.iter().enumerate() {
        ipad[index] ^= byte;
        opad[index] ^= byte;
    }
    inner.update(ipad);
    inner.update(data);
    let inner = inner.finalize();
    outer.update(opad);
    outer.update(&inner[..]);
    let outer = outer.finalize();

    let mut out = [0u8; 20];
    out.copy_from_slice(&outer[..]);
    out
}

/// 标准字母表 base64 编码，带填充；只供测试构造哈希行与私钥头使用。
#[cfg(test)]
pub(crate) fn b64_encode(input: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(triple >> 18) as usize & 0x3f] as char);
        out.push(TABLE[(triple >> 12) as usize & 0x3f] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(triple >> 6) as usize & 0x3f] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[triple as usize & 0x3f] as char
        } else {
            '='
        });
    }
    out
}

/// 标准字母表 base64 解码，容忍缺失填充与截断输入（用于只读前若干字节）。
pub(crate) fn b64_decode(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() / 4 * 3);
    let mut buffer = 0u32;
    let mut bits = 0u32;

    for byte in input.bytes() {
        let value = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' => break,
            _ => return None,
        } as u32;
        buffer = (buffer << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    Some(out)
}

fn read_optional(path: &Path) -> Result<Option<String>, AppError> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(AppError::new(ErrorCode::FileIoFailed)
            .with_detail(format!("读取 {} 失败：{error}", path.display()))),
    }
}

fn write_atomic(path: &Path, text: &str) -> Result<(), AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| write_failed(path, error.to_string()))?;
    }
    let temp = path.with_extension("lithterm.tmp");
    {
        let mut file =
            fs::File::create(&temp).map_err(|error| write_failed(&temp, error.to_string()))?;
        file.write_all(text.as_bytes())
            .map_err(|error| write_failed(&temp, error.to_string()))?;
        file.sync_all()
            .map_err(|error| write_failed(&temp, error.to_string()))?;
    }
    fs::rename(&temp, path).map_err(|error| write_failed(path, error.to_string()))
}

fn write_failed(path: &Path, detail: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::HostKeyWriteFailed).with_detail(format!(
        "写入 {} 失败：{}",
        path.display(),
        detail.into()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ED25519_BLOB: &str =
        "AAAAC3NzaC1lZDI1NTE5AAAAIL2h0nH8dQ0m7hV0Yy3sQ0m8m9V0kZ0n5o0m5x5x5x5x";
    const ED25519: &str =
        "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIL2h0nH8dQ0m7hV0Yy3sQ0m8m9V0kZ0n5o0m5x5x5x5x";
    const RSA: &str = "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC7comment";

    fn temp_file() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().expect("临时目录");
        let path = dir.path().join("known_hosts");
        (dir, path)
    }

    #[test]
    fn should_report_unknown_when_file_missing() {
        let (_dir, path) = temp_file();
        let status = check(&path, "example.com", 22, "ssh-ed25519", "AAAA").expect("判定");
        assert_eq!(status, HostKeyStatus::Unknown);
    }

    #[test]
    fn should_trust_after_learn() {
        let (_dir, path) = temp_file();
        learn(&path, "example.com", 22, ED25519).expect("写入");
        let status = check(
            &path,
            "example.com",
            22,
            "ssh-ed25519",
            ED25519.split(' ').nth(1).unwrap(),
        )
        .expect("判定");
        assert_eq!(status, HostKeyStatus::Trusted);
    }

    #[test]
    fn should_report_changed_when_key_differs() {
        let (_dir, path) = temp_file();
        learn(&path, "example.com", 22, ED25519).expect("写入");
        let status = check(&path, "example.com", 22, "ssh-rsa", "AAAAB3NzaC1yc2E").expect("判定");
        match status {
            HostKeyStatus::Changed(recorded) => {
                assert_eq!(recorded.key_type, "ssh-ed25519");
                assert!(recorded.blob.starts_with("AAAAC3"));
            }
            other => panic!("应为 Changed，实际 {other:?}"),
        }
    }

    #[test]
    fn should_block_revoked_host() {
        let (_dir, path) = temp_file();
        let text = format!("@revoked * {}", ED25519);
        fs::write(&path, text).expect("写入");
        let status = check(&path, "example.com", 22, "ssh-ed25519", "AAAAC3").expect("判定");
        assert_eq!(status, HostKeyStatus::Revoked);
    }

    #[test]
    fn should_match_wildcard_and_case_insensitive() {
        let (_dir, path) = temp_file();
        fs::write(&path, format!("*.Example.COM {ED25519}")).expect("写入");
        let status = check(&path, "a.example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(status, HostKeyStatus::Trusted);
    }

    #[test]
    fn should_separate_port_specific_entry() {
        let (_dir, path) = temp_file();
        learn(&path, "example.com", 2222, ED25519).expect("写入");
        let by_port = check(&path, "example.com", 2222, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(by_port, HostKeyStatus::Trusted);
        let by_default =
            check(&path, "example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(
            by_default,
            HostKeyStatus::Unknown,
            "22 端口不应命中 [host]:2222"
        );
    }

    #[test]
    fn should_forget_only_matching_lines() {
        let (_dir, path) = temp_file();
        learn(&path, "keep.example.com", 22, RSA).expect("写入");
        learn(&path, "drop.example.com", 22, ED25519).expect("写入");
        let removed = forget(&path, "drop.example.com", 22).expect("删除");
        assert_eq!(removed, 1);
        let text = fs::read_to_string(&path).expect("读取");
        assert!(text.contains("keep.example.com"));
        assert!(!text.contains("drop.example.com"));
    }

    #[test]
    fn should_return_zero_when_forget_hits_nothing() {
        let (_dir, path) = temp_file();
        learn(&path, "keep.example.com", 22, RSA).expect("写入");
        let before = fs::read_to_string(&path).expect("读取");
        assert_eq!(forget(&path, "other.example.com", 22).expect("删除"), 0);
        assert_eq!(fs::read_to_string(&path).expect("读取"), before);
    }

    #[test]
    fn should_match_hashed_host_entry() {
        let (_dir, path) = temp_file();
        let salt = b"0123456789abcdefghij";
        let digest = hmac_sha1(salt, b"secret.example.com");
        let hashed = format!("|1|{}|{}", b64_encode(salt), b64_encode(&digest));
        fs::write(&path, format!("{hashed} {ED25519}")).expect("写入");
        let status =
            check(&path, "secret.example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(status, HostKeyStatus::Trusted);
        let other =
            check(&path, "other.example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(other, HostKeyStatus::Unknown);
    }

    #[test]
    fn should_forget_hashed_entry() {
        let (_dir, path) = temp_file();
        let salt = b"zzzz";
        let digest = hmac_sha1(salt, b"secret.example.com");
        let hashed = format!("|1|{}|{}", b64_encode(salt), b64_encode(&digest));
        fs::write(&path, format!("{hashed} {ED25519}\n")).expect("写入");
        assert_eq!(forget(&path, "secret.example.com", 22).expect("删除"), 1);
        assert_eq!(fs::read_to_string(&path).expect("读取"), "");
    }

    #[test]
    fn should_ignore_comments_and_blank_lines() {
        let (_dir, path) = temp_file();
        fs::write(&path, "# 注释\n\n   \n").expect("写入");
        let status = check(&path, "example.com", 22, "ssh-ed25519", "AAA").expect("判定");
        assert_eq!(status, HostKeyStatus::Unknown);
    }

    #[test]
    fn should_respect_negation_pattern() {
        let (_dir, path) = temp_file();
        fs::write(&path, format!("*.example.com,!bad.example.com {ED25519}")).expect("写入");
        let blocked =
            check(&path, "bad.example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(blocked, HostKeyStatus::Unknown);
        let allowed =
            check(&path, "ok.example.com", 22, "ssh-ed25519", ED25519_BLOB).expect("判定");
        assert_eq!(allowed, HostKeyStatus::Trusted);
    }

    #[test]
    fn should_glob_match_question_mark() {
        assert!(glob_match(b"host?", b"host1"));
        assert!(!glob_match(b"host?", b"host12"));
        assert!(glob_match(b"*", b""));
    }
}
