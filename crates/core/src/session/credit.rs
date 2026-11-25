//! 输出信用与确认结算（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-015、DD-0001 4.1.1「发送闸门」「确认结算」「边界与错误」
//!
//! 待发队列上限 4MB、在途上限 2MB；确认按批次序号整体回收，已用额度以 `term_ack`
//! 的累计字节数覆盖，不按批次累加，避免乱序重复计数。3s 未确认转「输出暂停」，
//! 30s 未确认结束读取任务但保留缓冲。

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use super::batcher::OutputBatch;
use crate::error::{AppError, ErrorCode};

/// 待发队列上限。
pub const QUEUED_LIMIT_BYTES: usize = 4 * 1024 * 1024;

/// 在途数据上限。
pub const INFLIGHT_LIMIT_BYTES: usize = 2 * 1024 * 1024;

/// 超过该时长没有确认即暂停读取。
pub const ACK_PAUSE_AFTER: Duration = Duration::from_secs(3);

/// 超过该时长没有确认即结束读取任务。
pub const ACK_STOP_AFTER: Duration = Duration::from_secs(30);

/// 读取闸门状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadGate {
    /// 正常读取
    Running,
    /// 确认超时：停止读取并在状态栏标「输出暂停」
    Paused,
    /// 确认长时间未到：结束读取任务，缓冲保留
    Stopped,
}

/// 待发队列与在途额度。
#[derive(Debug)]
pub struct OutputCredit {
    queued: VecDeque<OutputBatch>,
    queued_bytes: usize,
    inflight: VecDeque<(u64, usize)>,
    sent_bytes: usize,
    acked_bytes: usize,
    oldest_sent: Option<Instant>,
}

impl OutputCredit {
    /// 新建空的信用账本。
    pub fn new() -> Self {
        Self {
            queued: VecDeque::new(),
            queued_bytes: 0,
            inflight: VecDeque::new(),
            sent_bytes: 0,
            acked_bytes: 0,
            oldest_sent: None,
        }
    }

    /// 入队一批；待发累计会超过 4MB 时返回 `false`，调用方应停止读取。
    pub fn enqueue(&mut self, batch: OutputBatch) -> bool {
        let overflow = self.queued_bytes + batch.len() > QUEUED_LIMIT_BYTES;
        if overflow {
            return false;
        }
        self.queued_bytes += batch.len();
        self.queued.push_back(batch);
        true
    }

    /// 待发字节数。
    pub fn queued_bytes(&self) -> usize {
        self.queued_bytes
    }

    /// 待发队列是否还能容下 `len` 字节；不足表示应停读。
    pub fn has_room(&self, len: usize) -> bool {
        self.queued_bytes + len <= QUEUED_LIMIT_BYTES
    }

    /// 在途字节数，取「已发累计 − 已确认累计」。
    pub fn inflight_bytes(&self) -> usize {
        self.sent_bytes.saturating_sub(self.acked_bytes)
    }

    /// 取下一批可发送的批；在途加本批超过 2MB 或队列为空时返回 `None`。
    pub fn next_sendable(&mut self, now: Instant) -> Option<OutputBatch> {
        let front_len = self.queued.front()?.len();
        if self.inflight_bytes() + front_len > INFLIGHT_LIMIT_BYTES {
            return None;
        }
        let batch = self.queued.pop_front()?;
        self.queued_bytes -= batch.len();
        self.sent_bytes += batch.len();
        if self.oldest_sent.is_none() {
            self.oldest_sent = Some(now);
        }
        self.inflight.push_back((batch.seq, batch.len()));
        Some(batch)
    }

    /// 结算一次确认。
    ///
    /// `seq` 是已确认的最大批序号，`bytes` 是该点之前的累计已确认字节数；
    /// 序号不大于 `seq` 的批次整体移出在途，已用额度以 `bytes` 覆盖。
    pub fn ack(&mut self, seq: u64, bytes: usize, now: Instant) {
        while let Some((head_seq, _)) = self.inflight.front().copied() {
            if head_seq > seq {
                break;
            }
            self.inflight.pop_front();
        }
        self.acked_bytes = bytes.min(self.sent_bytes).max(self.acked_bytes);
        self.oldest_sent = if self.inflight.is_empty() {
            None
        } else {
            Some(now)
        };
    }

    /// 读取闸门：按最老的在途批次判定 3s / 30s 两档。
    pub fn gate(&self, now: Instant) -> ReadGate {
        let Some(since) = self.oldest_sent else {
            return ReadGate::Running;
        };
        let waited = now.saturating_duration_since(since);
        if waited >= ACK_STOP_AFTER {
            return ReadGate::Stopped;
        }
        if waited >= ACK_PAUSE_AFTER {
            return ReadGate::Paused;
        }
        ReadGate::Running
    }
}

impl Default for OutputCredit {
    fn default() -> Self {
        Self::new()
    }
}

/// 确认超时时交给界面的错误对象（`E-IPC-002`）。
pub fn ack_timeout_error() -> AppError {
    AppError::new(ErrorCode::IpcConsumerStalled)
        .with_hint("界面消费停滞，输出已暂停")
        .with_detail(format!("{}s 未收到 term_ack", ACK_PAUSE_AFTER.as_secs()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn batch(seq: u64, len: usize) -> OutputBatch {
        OutputBatch {
            seq,
            data: vec![b'a'; len],
        }
    }

    #[test]
    fn should_refuse_enqueue_when_queue_would_exceed_limit() {
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, QUEUED_LIMIT_BYTES)));
        assert!(!credit.enqueue(batch(2, 1)), "超过 4MB 必须拒绝");
        assert_eq!(credit.queued_bytes(), QUEUED_LIMIT_BYTES);
    }

    #[test]
    fn should_stop_sending_when_inflight_reaches_limit() {
        let base = Instant::now();
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, INFLIGHT_LIMIT_BYTES / 2)));
        assert!(credit.enqueue(batch(2, INFLIGHT_LIMIT_BYTES / 2 + 1)));

        assert!(credit.next_sendable(base).is_some());
        assert_eq!(credit.inflight_bytes(), INFLIGHT_LIMIT_BYTES / 2);
        assert!(
            credit.next_sendable(base).is_none(),
            "在途将超 2MB 时不得发送"
        );
    }

    #[test]
    fn should_release_credit_by_accumulated_bytes_when_acked() {
        let base = Instant::now();
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, 1000)));
        assert!(credit.enqueue(batch(2, 2000)));
        assert!(credit.next_sendable(base).is_some());
        assert!(credit.next_sendable(base).is_some());
        assert_eq!(credit.inflight_bytes(), 3000);

        credit.ack(1, 1000, base);
        assert_eq!(credit.inflight_bytes(), 2000, "只回收已确认的一段");

        credit.ack(2, 3000, base);
        assert_eq!(credit.inflight_bytes(), 0);
        assert_eq!(credit.gate(base + ACK_STOP_AFTER), ReadGate::Running);
    }

    #[test]
    fn should_ignore_ack_bytes_beyond_sent_total() {
        let base = Instant::now();
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, 10)));
        assert!(credit.next_sendable(base).is_some());
        credit.ack(1, 9999, base);
        assert_eq!(credit.inflight_bytes(), 0);
    }

    #[test]
    fn should_pause_after_three_seconds_and_stop_after_thirty() {
        let base = Instant::now();
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, 8)));
        assert!(credit.next_sendable(base).is_some());

        assert_eq!(credit.gate(base + ACK_PAUSE_AFTER / 2), ReadGate::Running);
        assert_eq!(credit.gate(base + ACK_PAUSE_AFTER), ReadGate::Paused);
        assert_eq!(credit.gate(base + ACK_STOP_AFTER), ReadGate::Stopped);
    }

    #[test]
    fn should_reset_ack_timer_when_ack_arrives() {
        let base = Instant::now();
        let mut credit = OutputCredit::new();
        assert!(credit.enqueue(batch(1, 8)));
        assert!(credit.next_sendable(base).is_some());
        let later = base + ACK_PAUSE_AFTER;
        credit.ack(1, 8, later);
        assert_eq!(credit.gate(later + ACK_PAUSE_AFTER / 2), ReadGate::Running);
    }

    #[test]
    fn should_expose_ipc_002_when_ack_times_out() {
        let error = ack_timeout_error();
        assert_eq!(error.code, ErrorCode::IpcConsumerStalled.as_str());
    }
}
