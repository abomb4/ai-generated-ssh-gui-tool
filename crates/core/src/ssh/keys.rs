//! 私钥发现（CMP-008）。
//!
//! Ref: TASK-0006 / FR-008、FR-009、DD-0001 4.1.2「私钥发现」第 3 条
//!
//! 只读 `~/.ssh` 一层，不递归、不解析私钥主体、不写任何文件。每个候选只读
//! 首 200 字节判定类型与是否加密，足够界面给出「可用 / 需要口令」的提示。

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use super::known_hosts::b64_decode;

/// 首 200 字节足以覆盖 OpenSSH 头的魔数与 cipher 字段。
const HEAD_BYTES: u64 = 200;

/// 固定优先的候选文件名；其余匹配 `id_*` 的文件排在后面。
const PREFERRED_NAMES: [&str; 4] = ["id_ed25519", "id_rsa", "id_ecdsa", "id_dsa"];

/// 一个候选私钥。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyCandidate {
    /// 私钥绝对路径
    pub path: PathBuf,
    /// 密钥类型；无法判定时为 `unknown`
    pub algorithm: String,
    /// 是否带口令
    pub encrypted: bool,
}

/// 枚举候选私钥。目录不存在或不可读时返回空数组，不报错。
pub fn list_keys(ssh_dir: &Path) -> Vec<KeyCandidate> {
    let Ok(entries) = fs::read_dir(ssh_dir) else {
        return Vec::new();
    };

    let mut preferred: Vec<KeyCandidate> = Vec::new();
    let mut others: Vec<KeyCandidate> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if name.ends_with(".pub") || !name.starts_with("id_") {
            continue;
        }
        if !entry
            .file_type()
            .map(|kind| kind.is_file())
            .unwrap_or(false)
        {
            continue;
        }
        let Some(candidate) = inspect(&path) else {
            continue;
        };
        if PREFERRED_NAMES.contains(&name) {
            preferred.push(candidate);
        } else {
            others.push(candidate);
        }
    }

    preferred.sort_by(|left, right| {
        let left_index = rank(&left.path);
        let right_index = rank(&right.path);
        left_index.cmp(&right_index)
    });
    others.sort_by(|left, right| left.path.cmp(&right.path));
    preferred.extend(others);
    preferred
}

fn rank(path: &Path) -> usize {
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    PREFERRED_NAMES
        .iter()
        .position(|candidate| *candidate == name)
        .unwrap_or(PREFERRED_NAMES.len())
}

/// 读取头部并判定；读不到或不是私钥时返回 `None`。
fn inspect(path: &Path) -> Option<KeyCandidate> {
    let head = read_head(path)?;
    let text = String::from_utf8_lossy(&head);

    if text.contains("BEGIN OPENSSH PRIVATE KEY") {
        let encrypted = openssh_encrypted(&text).unwrap_or(true);
        return Some(KeyCandidate {
            path: path.to_path_buf(),
            algorithm: public_algorithm(path).unwrap_or_else(|| "unknown".to_owned()),
            encrypted,
        });
    }

    for (marker, algorithm) in [
        ("BEGIN RSA PRIVATE KEY", "ssh-rsa"),
        ("BEGIN EC PRIVATE KEY", "ecdsa-sha2-nistp256"),
        ("BEGIN DSA PRIVATE KEY", "ssh-dss"),
    ] {
        if text.contains(marker) {
            return Some(KeyCandidate {
                path: path.to_path_buf(),
                algorithm: algorithm.to_owned(),
                encrypted: text.contains("Proc-Type: 4,ENCRYPTED"),
            });
        }
    }

    None
}

fn read_head(path: &Path) -> Option<Vec<u8>> {
    let file = fs::File::open(path).ok()?;
    let mut buffer = Vec::with_capacity(HEAD_BYTES as usize);
    file.take(HEAD_BYTES).read_to_end(&mut buffer).ok()?;
    Some(buffer)
}

/// OpenSSH 私有容器里 cipher 字段是否为 `none`；解析不出来时按加密处理。
fn openssh_encrypted(text: &str) -> Option<bool> {
    let body: String = text
        .lines()
        .skip_while(|line| !line.contains("BEGIN OPENSSH PRIVATE KEY"))
        .skip(1)
        .take_while(|line| !line.contains("END OPENSSH PRIVATE KEY"))
        .collect();
    let raw = b64_decode(&body)?;
    let magic = b"openssh-key-v1\0";
    if raw.len() < magic.len() + 4 || &raw[..magic.len()] != magic.as_slice() {
        return None;
    }
    let mut cursor = magic.len();
    let length = u32::from_be_bytes([
        raw[cursor],
        raw[cursor + 1],
        raw[cursor + 2],
        raw[cursor + 3],
    ]) as usize;
    cursor += 4;
    let cipher = raw.get(cursor..cursor + length)?;
    Some(cipher != b"none".as_slice())
}

/// 同目录 `.pub` 的首个字段即算法名；没有 `.pub` 时返回 `None`。
fn public_algorithm(path: &Path) -> Option<String> {
    let mut name = path.file_name()?.to_os_string();
    name.push(".pub");
    let public_path = path.with_file_name(name);
    let text = fs::read_to_string(public_path).ok()?;
    text.split_whitespace().next().map(|value| value.to_owned())
}

#[cfg(test)]
mod tests {
    use super::super::known_hosts::b64_encode;
    use super::*;

    fn write(dir: &Path, name: &str, content: &[u8]) {
        fs::write(dir.join(name), content).expect("写入测试文件");
    }

    #[test]
    fn should_return_empty_when_dir_missing() {
        let dir = tempfile::tempdir().expect("临时目录");
        let missing = dir.path().join("nope");
        assert!(list_keys(&missing).is_empty());
    }

    #[test]
    fn should_detect_pem_rsa_and_encryption() {
        let dir = tempfile::tempdir().expect("临时目录");
        write(
            dir.path(),
            "id_rsa",
            b"-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\n",
        );
        let keys = list_keys(dir.path());
        assert_eq!(keys.len(), 1);
        assert_eq!(keys[0].algorithm, "ssh-rsa");
        assert!(keys[0].encrypted);
    }

    #[test]
    fn should_read_openssh_cipher_from_pub_sibling() {
        let dir = tempfile::tempdir().expect("临时目录");
        // openssh-key-v1\0 + cipher "none" + 残内容
        let mut raw = Vec::new();
        raw.extend_from_slice(b"openssh-key-v1\0");
        raw.extend_from_slice(&4u32.to_be_bytes());
        raw.extend_from_slice(b"none");
        let encoded = b64_encode(&raw);
        let body = format!(
            "-----BEGIN OPENSSH PRIVATE KEY-----\n{encoded}\n-----END OPENSSH PRIVATE KEY-----\n"
        );
        write(dir.path(), "id_ed25519", body.as_bytes());
        write(
            dir.path(),
            "id_ed25519.pub",
            b"ssh-ed25519 AAAAC3 comment\n",
        );

        let keys = list_keys(dir.path());
        assert_eq!(keys.len(), 1, ".pub 不应进候选");
        assert_eq!(keys[0].algorithm, "ssh-ed25519");
        assert!(!keys[0].encrypted);
    }

    #[test]
    fn should_mark_openssh_key_encrypted_when_cipher_present() {
        let dir = tempfile::tempdir().expect("临时目录");
        let mut raw = Vec::new();
        raw.extend_from_slice(b"openssh-key-v1\0");
        raw.extend_from_slice(&11u32.to_be_bytes());
        raw.extend_from_slice(b"aes256-ctr");
        let encoded = b64_encode(&raw);
        let body = format!(
            "-----BEGIN OPENSSH PRIVATE KEY-----\n{encoded}\n-----END OPENSSH PRIVATE KEY-----\n"
        );
        write(dir.path(), "id_ed25519", body.as_bytes());

        let keys = list_keys(dir.path());
        assert_eq!(keys.len(), 1);
        assert!(keys[0].encrypted);
    }

    #[test]
    fn should_skip_non_key_files() {
        let dir = tempfile::tempdir().expect("临时目录");
        write(dir.path(), "id_ed25519.pub", b"ssh-ed25519 AAAA\n");
        write(dir.path(), "config", b"Host *\n");
        write(dir.path(), "id_note.txt", b"hello");
        assert!(list_keys(dir.path()).is_empty());
    }

    #[test]
    fn should_keep_fixed_names_first() {
        let dir = tempfile::tempdir().expect("临时目录");
        write(dir.path(), "id_zzz", b"-----BEGIN RSA PRIVATE KEY-----\n");
        write(dir.path(), "id_rsa", b"-----BEGIN RSA PRIVATE KEY-----\n");
        let keys = list_keys(dir.path());
        assert!(keys[0].path.ends_with("id_rsa"), "固定名应排在前面");
    }
}
