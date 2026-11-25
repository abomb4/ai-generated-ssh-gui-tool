//! 输出批次聚合（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-015、DD-0001 4.1.1「输出泵」「发送闸门」
//!
//! 读到数据先进聚合器，满足「累计 64KB」或「距上批 16ms」即冲刷；单批上限 256KB，
//! 超出部分留在聚合器等下一批。批次序号自增，供确认结算按序号整体回收。

use std::time::{Duration, Instant};

/// 冲刷阈值：待发累计达到 64KB 立即成批。
pub const FLUSH_BYTES: usize = 64 * 1024;

/// 冲刷间隔：距上批满 16ms 时成批。
pub const FLUSH_INTERVAL: Duration = Duration::from_millis(16);

/// 单批上限：超出部分留在聚合器。
pub const MAX_BATCH_BYTES: usize = 256 * 1024;

/// 一批待发给界面的输出。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutputBatch {
    /// 自增序号，同一会话内从 1 开始
    pub seq: u64,
    /// 批内容，长度不超过 `MAX_BATCH_BYTES`
    pub data: Vec<u8>,
}

impl OutputBatch {
    /// 批内字节数。
    pub fn len(&self) -> usize {
        self.data.len()
    }

    /// 批是否为空；`take_batch` 不会产出空批。
    pub fn is_empty(&self) -> bool {
        self.data.is_empty()
    }
}

/// 输出聚合器。
#[derive(Debug)]
pub struct OutputBatcher {
    pending: Vec<u8>,
    next_seq: u64,
    last_flush: Instant,
}

impl OutputBatcher {
    /// 以当前时刻为「上批时间」新建聚合器。
    pub fn new(now: Instant) -> Self {
        Self {
            pending: Vec::with_capacity(FLUSH_BYTES),
            next_seq: 1,
            last_flush: now,
        }
    }

    /// 追加一次读到的字节。
    pub fn push(&mut self, data: &[u8]) {
        self.pending.extend_from_slice(data);
    }

    /// 当前待发字节数。
    pub fn pending_bytes(&self) -> usize {
        self.pending.len()
    }

    /// 是否该成批：有待发数据，且达到 64KB 或距上批满 16ms。
    pub fn should_flush(&self, now: Instant) -> bool {
        if self.pending.is_empty() {
            return false;
        }
        if self.pending.len() >= FLUSH_BYTES {
            return true;
        }
        now.saturating_duration_since(self.last_flush) >= FLUSH_INTERVAL
    }

    /// 取一批，最多 `MAX_BATCH_BYTES`；不该成批时返回 `None`。
    pub fn take_batch(&mut self, now: Instant) -> Option<OutputBatch> {
        if !self.should_flush(now) {
            return None;
        }
        let take = self.pending.len().min(MAX_BATCH_BYTES);
        let data: Vec<u8> = self.pending.drain(..take).collect();
        let seq = self.next_seq;
        self.next_seq += 1;
        self.last_flush = now;
        Some(OutputBatch { seq, data })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SMALL: usize = 1024;

    #[test]
    fn should_not_flush_before_threshold_or_interval() {
        let base = Instant::now();
        let mut batcher = OutputBatcher::new(base);
        batcher.push(&vec![b'a'; SMALL]);
        let soon = base + Duration::from_millis(1);
        assert!(!batcher.should_flush(soon));
        assert!(batcher.take_batch(soon).is_none());
        assert_eq!(batcher.pending_bytes(), SMALL);
    }

    #[test]
    fn should_flush_when_interval_elapsed() {
        let base = Instant::now();
        let mut batcher = OutputBatcher::new(base);
        batcher.push(b"hello");
        let later = base + FLUSH_INTERVAL;
        let batch = batcher.take_batch(later).expect("满 16ms 应成批");
        assert_eq!(batch.seq, 1);
        assert_eq!(batch.data, b"hello");
        assert_eq!(batcher.pending_bytes(), 0);
    }

    #[test]
    fn should_flush_immediately_when_threshold_reached() {
        let base = Instant::now();
        let mut batcher = OutputBatcher::new(base);
        batcher.push(&vec![b'x'; FLUSH_BYTES]);
        let batch = batcher.take_batch(base).expect("满 64KB 应立即成批");
        assert_eq!(batch.len(), FLUSH_BYTES);
    }

    #[test]
    fn should_cap_batch_and_keep_remainder() {
        let base = Instant::now();
        let mut batcher = OutputBatcher::new(base);
        let total = MAX_BATCH_BYTES + SMALL;
        batcher.push(&vec![b'z'; total]);
        let batch = batcher.take_batch(base).expect("超出阈值应成批");
        assert_eq!(batch.len(), MAX_BATCH_BYTES);
        assert_eq!(batcher.pending_bytes(), SMALL);
        let next = batcher
            .take_batch(base + FLUSH_INTERVAL)
            .expect("余量按间隔成批");
        assert_eq!(next.len(), SMALL);
        assert_eq!(next.seq, 2, "序号必须连续");
    }

    #[test]
    fn should_never_produce_empty_batch() {
        let base = Instant::now();
        let mut batcher = OutputBatcher::new(base);
        assert!(batcher.take_batch(base + Duration::from_secs(1)).is_none());
    }
}
