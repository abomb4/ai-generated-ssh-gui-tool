//! 输出流水线：原文环 → 聚合器 → 待发队列（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、FR-015、FR-044、DD-0001 4.1.1 关键流程第 2 至 4 条
//!
//! 把三件互相关联的动作放在一处，保证顺序不被打乱：
//! 读到字节先写原文环（编码切换要重放），再进聚合器；聚合器成批后进待发队列，
//! 待发满 4MB 就返回「停读」；发送受 2MB 在途额度约束；`term_ack` 按序号回收额度。
//! 所有时间都由调用方传入，便于用可暂停时钟做确定性测试。

use std::time::Instant;

use super::batcher::{OutputBatch, OutputBatcher, MAX_BATCH_BYTES};
use super::credit::{OutputCredit, ReadGate};
use super::replay::ReplayRing;

/// 一条会话的输出流水线。
#[derive(Debug)]
pub struct OutputPipeline {
    batcher: OutputBatcher,
    credit: OutputCredit,
    replay: ReplayRing,
}

impl OutputPipeline {
    /// 按设计容量（4MB 原文环）新建。
    pub fn new(now: Instant) -> Self {
        Self::with_replay_capacity(now, super::replay::REPLAY_CAPACITY)
    }

    /// 指定原文环容量新建；只供测试与后续冷区方案使用。
    pub fn with_replay_capacity(now: Instant, replay_capacity: usize) -> Self {
        Self {
            batcher: OutputBatcher::new(now),
            credit: OutputCredit::new(),
            replay: ReplayRing::with_capacity(replay_capacity),
        }
    }

    /// 收到一次远端输出：先写原文环，再进聚合器。
    ///
    /// 调用前应确认 [`Self::read_gate`] 与 [`Self::flush_ready`] 的返回值都表示可以继续读取；
    /// 停读期间不再调用本方法，否则待发队列会越过 4MB 上限。
    pub fn on_output(&mut self, data: &[u8]) {
        if data.is_empty() {
            return;
        }
        self.replay.write(data);
        self.batcher.push(data);
    }

    /// 把已到条件的批次移进待发队列。
    ///
    /// 返回 `false` 表示待发队列已满，调用方应停止读取；剩余字节仍留在聚合器里。
    pub fn flush_ready(&mut self, now: Instant) -> bool {
        loop {
            if !self.batcher.should_flush(now) {
                return true;
            }
            let next_len = self.batcher.pending_bytes().min(MAX_BATCH_BYTES);
            if !self.credit.has_room(next_len) {
                return false;
            }
            let Some(batch) = self.batcher.take_batch(now) else {
                return true;
            };
            let accepted = self.credit.enqueue(batch);
            if !accepted {
                // `has_room` 已判过，这里只可能是并发误用；保守返回停读
                return false;
            }
        }
    }

    /// 取下一批可发送的批；在途加本批超过 2MB 或队列为空时返回 `None`。
    pub fn take_sendable(&mut self, now: Instant) -> Option<OutputBatch> {
        self.credit.next_sendable(now)
    }

    /// 结算一次确认；`seq` 为已确认的最大批序号，`bytes` 为该点之前的累计已确认字节数。
    pub fn on_ack(&mut self, seq: u64, bytes: usize, now: Instant) {
        self.credit.ack(seq, bytes, now);
    }

    /// 读取闸门：3s 未确认转暂停，30s 未确认转停止。
    pub fn read_gate(&self, now: Instant) -> ReadGate {
        self.credit.gate(now)
    }

    /// 原文环快照，按「最早可达 → 最新」排列，供编码切换重放。
    pub fn replay(&self) -> Vec<u8> {
        self.replay.snapshot()
    }

    /// 聚合器中还没成批的字节数。
    pub fn pending_bytes(&self) -> usize {
        self.batcher.pending_bytes()
    }

    /// 待发队列中的字节数。
    pub fn queued_bytes(&self) -> usize {
        self.credit.queued_bytes()
    }

    /// 已发未确认的字节数。
    pub fn inflight_bytes(&self) -> usize {
        self.credit.inflight_bytes()
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::super::batcher::FLUSH_BYTES;
    use super::super::credit::{
        ACK_PAUSE_AFTER, ACK_STOP_AFTER, INFLIGHT_LIMIT_BYTES, QUEUED_LIMIT_BYTES,
    };
    use super::*;

    #[test]
    fn should_flush_replay_and_batcher_together() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 64);
        pipeline.on_output(b"hello");
        assert_eq!(pipeline.pending_bytes(), 5);
        assert_eq!(pipeline.replay(), b"hello");

        assert!(pipeline.flush_ready(base + Duration::from_millis(20)));
        assert_eq!(pipeline.pending_bytes(), 0);
        assert_eq!(pipeline.queued_bytes(), 5);
        assert_eq!(pipeline.replay(), b"hello", "原文环不受成批影响");
    }

    #[test]
    fn should_keep_remainder_in_batcher_until_next_interval() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 512 * 1024);
        let total = MAX_BATCH_BYTES + 1024;
        pipeline.on_output(&vec![b'a'; total]);
        assert!(pipeline.flush_ready(base));
        assert_eq!(pipeline.queued_bytes(), MAX_BATCH_BYTES);
        assert_eq!(pipeline.pending_bytes(), 1024);

        assert!(pipeline.flush_ready(base + Duration::from_millis(20)));
        assert_eq!(pipeline.queued_bytes(), total);
        assert_eq!(pipeline.pending_bytes(), 0);
    }

    #[test]
    fn should_stop_reading_when_queued_queue_is_full() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 8 * 1024 * 1024);
        let chunk = vec![b'x'; FLUSH_BYTES];
        for _round in 0..(QUEUED_LIMIT_BYTES / FLUSH_BYTES) {
            pipeline.on_output(&chunk);
            assert!(pipeline.flush_ready(base), "未满时应继续读取");
        }
        pipeline.on_output(&chunk);
        assert!(!pipeline.flush_ready(base), "超过 4MB 必须停读");
        assert_eq!(pipeline.queued_bytes(), QUEUED_LIMIT_BYTES);
        assert!(pipeline.pending_bytes() > 0, "越限的字节留在聚合器");
    }

    #[test]
    fn should_resume_after_ack_releases_credit() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 8 * 1024 * 1024);
        let chunk = vec![b'y'; FLUSH_BYTES];
        for _round in 0..(QUEUED_LIMIT_BYTES / FLUSH_BYTES) {
            pipeline.on_output(&chunk);
            pipeline.flush_ready(base);
        }
        pipeline.on_output(&chunk);
        assert!(!pipeline.flush_ready(base));

        let mut sent_bytes = 0;
        let mut last_seq = 0;
        while let Some(batch) = pipeline.take_sendable(base) {
            sent_bytes += batch.len();
            last_seq = batch.seq;
        }
        pipeline.on_ack(last_seq, sent_bytes, base);
        assert!(pipeline.flush_ready(base), "额度释放后应恢复入队");
        assert_eq!(pipeline.pending_bytes(), 0);
    }

    #[test]
    fn should_gate_sending_at_two_megabytes_in_flight() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 8 * 1024 * 1024);
        let chunk = vec![b'z'; FLUSH_BYTES];
        for _round in 0..(INFLIGHT_LIMIT_BYTES / FLUSH_BYTES + 4) {
            pipeline.on_output(&chunk);
            pipeline.flush_ready(base);
        }

        let mut sent = 0;
        while let Some(batch) = pipeline.take_sendable(base) {
            sent += batch.len();
            assert!(sent <= INFLIGHT_LIMIT_BYTES, "在途不得超过 2MB");
        }
        assert_eq!(sent, INFLIGHT_LIMIT_BYTES);
        assert!(pipeline.queued_bytes() > 0, "超出的批次应留在待发队列");
    }

    #[test]
    fn should_expose_ack_timeout_gates() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 1024);
        pipeline.on_output(&vec![b'g'; FLUSH_BYTES]);
        pipeline.flush_ready(base);
        assert!(pipeline.take_sendable(base).is_some());

        assert_eq!(pipeline.read_gate(base), ReadGate::Running);
        assert_eq!(pipeline.read_gate(base + ACK_PAUSE_AFTER), ReadGate::Paused);
        assert_eq!(pipeline.read_gate(base + ACK_STOP_AFTER), ReadGate::Stopped);
    }

    #[test]
    fn should_number_batches_consecutively_across_flushes() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 4096);
        pipeline.on_output(&vec![b'1'; FLUSH_BYTES]);
        pipeline.flush_ready(base);
        pipeline.on_output(&vec![b'2'; FLUSH_BYTES]);
        pipeline.flush_ready(base);

        let first = pipeline.take_sendable(base).expect("第一批");
        let second = pipeline.take_sendable(base).expect("第二批");
        assert_eq!(first.seq, 1);
        assert_eq!(second.seq, 2);
        assert_eq!(first.len(), FLUSH_BYTES);
        assert_eq!(second.len(), FLUSH_BYTES);
    }

    #[test]
    fn should_ignore_empty_output() {
        let base = Instant::now();
        let mut pipeline = OutputPipeline::with_replay_capacity(base, 64);
        pipeline.on_output(b"");
        assert_eq!(pipeline.pending_bytes(), 0);
        assert!(pipeline.replay().is_empty());
        assert!(pipeline.flush_ready(base + Duration::from_secs(1)));
        assert_eq!(pipeline.queued_bytes(), 0);
    }
}
