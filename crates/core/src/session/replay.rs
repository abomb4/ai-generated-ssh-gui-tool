//! 4MB 原文环，供编码切换重放（CMP-007）。
//!
//! Ref: TASK-0006 / FR-044、FR-045、DD-0001 4.1.1「原文环与回滚上限」「编码切换」
//!
//! 写入时覆盖最早字节，读取时按「最早可达字节 → 最新字节」一次取出。环写满后更早的
//! 字节不可重放，属已登记的限制；环只服务编码切换，不影响终端可滚动行数。

/// 原文环容量。
pub const REPLAY_CAPACITY: usize = 4 * 1024 * 1024;

/// 固定容量字节环。
#[derive(Debug)]
pub struct ReplayRing {
    buffer: Vec<u8>,
    start: usize,
    len: usize,
    first_line: u64,
}

impl ReplayRing {
    /// 按设计容量创建。
    pub fn new() -> Self {
        Self::with_capacity(REPLAY_CAPACITY)
    }

    /// 按指定容量创建，容量为 0 时按 1 处理。
    pub fn with_capacity(capacity: usize) -> Self {
        let capacity = capacity.max(1);
        Self {
            buffer: vec![0u8; capacity],
            start: 0,
            len: 0,
            first_line: 0,
        }
    }

    /// 环容量。
    pub fn capacity(&self) -> usize {
        self.buffer.len()
    }

    /// 当前已用字节数。
    pub fn len(&self) -> usize {
        self.len
    }

    /// 环内是否没有字节。
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    /// 首字节对应的行号，从 0 开始；被覆盖的换行会使它增大。
    pub fn first_line(&self) -> u64 {
        self.first_line
    }

    /// 写入一段字节；超出容量时覆盖最早的字节。
    pub fn write(&mut self, data: &[u8]) {
        if data.is_empty() {
            return;
        }
        let capacity = self.buffer.len();
        if data.len() >= capacity {
            let skip = data.len() - capacity;
            self.first_line += count_newlines(&data[..skip]);
            self.buffer.copy_from_slice(&data[skip..]);
            self.start = 0;
            self.len = capacity;
            return;
        }

        let overflow = (self.len + data.len()).saturating_sub(capacity);
        if overflow > 0 {
            let dropped = self.read_at(0, overflow);
            self.first_line += count_newlines(&dropped);
            self.start = (self.start + overflow) % capacity;
            self.len -= overflow;
        }

        let write_at = (self.start + self.len) % capacity;
        let head = data.len().min(capacity - write_at);
        self.buffer[write_at..write_at + head].copy_from_slice(&data[..head]);
        if head < data.len() {
            let rest = data.len() - head;
            self.buffer[..rest].copy_from_slice(&data[head..]);
        }
        self.len += data.len();
    }

    /// 按「最早可达 → 最新」取出全部字节。
    pub fn snapshot(&self) -> Vec<u8> {
        self.read_at(0, self.len)
    }

    /// 从逻辑偏移 `offset` 起读 `count` 个字节，越界部分自动截断。
    fn read_at(&self, offset: usize, count: usize) -> Vec<u8> {
        let available = self.len.saturating_sub(offset);
        let count = count.min(available);
        let capacity = self.buffer.len();
        let begin = (self.start + offset) % capacity;
        let head = count.min(capacity - begin);

        let mut out = Vec::with_capacity(count);
        out.extend_from_slice(&self.buffer[begin..begin + head]);
        if head < count {
            let rest = count - head;
            out.extend_from_slice(&self.buffer[..rest]);
        }
        out
    }
}

impl Default for ReplayRing {
    fn default() -> Self {
        Self::new()
    }
}

fn count_newlines(data: &[u8]) -> u64 {
    let mut total = 0u64;
    for byte in data {
        if *byte == b'\n' {
            total += 1;
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_return_empty_snapshot_when_nothing_written() {
        let ring = ReplayRing::with_capacity(16);
        assert!(ring.is_empty());
        assert!(ring.snapshot().is_empty());
        assert_eq!(ring.first_line(), 0);
    }

    #[test]
    fn should_keep_order_before_wrapping() {
        let mut ring = ReplayRing::with_capacity(16);
        ring.write(b"hello ");
        ring.write(b"world");
        assert_eq!(ring.len(), 11);
        assert_eq!(ring.snapshot(), b"hello world");
    }

    #[test]
    fn should_overwrite_oldest_bytes_when_full() {
        let mut ring = ReplayRing::with_capacity(8);
        ring.write(b"abcdefgh");
        ring.write(b"ij");
        assert_eq!(ring.len(), 8);
        assert_eq!(ring.snapshot(), b"cdefghij");
    }

    #[test]
    fn should_advance_first_line_by_overwritten_newlines() {
        let mut ring = ReplayRing::with_capacity(8);
        ring.write(b"ab\ncd\nef");
        ring.write(b"gh");
        assert_eq!(ring.first_line(), 0, "被覆盖的 ab 没有换行");
        ring.write(b"i\nj");
        assert_eq!(ring.first_line(), 1, "被覆盖的换行要计入");
        assert_eq!(ring.snapshot(), b"\nefghi\nj");
    }

    #[test]
    fn should_keep_only_tail_when_write_exceeds_capacity() {
        let mut ring = ReplayRing::with_capacity(4);
        ring.write(b"a\nb\nc\nd");
        assert_eq!(ring.snapshot(), b"\nc\nd");
        assert_eq!(ring.len(), 4);
        assert_eq!(ring.first_line(), 1);
    }

    #[test]
    fn should_ignore_empty_write() {
        let mut ring = ReplayRing::with_capacity(4);
        ring.write(b"");
        assert!(ring.is_empty());
    }

    #[test]
    fn should_use_designed_capacity_by_default() {
        let ring = ReplayRing::new();
        assert_eq!(ring.capacity(), REPLAY_CAPACITY);
    }
}
