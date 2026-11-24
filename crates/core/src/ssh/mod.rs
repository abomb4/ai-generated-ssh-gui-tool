//! SSH 传输与认证（CMP-008）。
//!
//! Ref: DD-0001 4.1.2「SSH 传输与认证」
//!
//! 目录边界：russh 的类型不出本目录，对上只暴露 `SshTransport` 与两条主机侧
//! 查询（`ssh_list_keys`、`ssh_forget_host`）。本切片先落不依赖网络的部分
//! ——`known_hosts` 读写与私钥发现；握手、认证与通道在 S3-02 的后续步骤接入。

pub mod keys;
pub mod known_hosts;

pub use keys::{list_keys, KeyCandidate};
pub use known_hosts::{HostKeyStatus, RecordedKey};
