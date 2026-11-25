//! 输出帧编码（CMP-007）。
//!
//! Ref: TASK-0006 / FR-014、DD-0001 3.4「字节序」、4.2.3 输出通道、4.3.3「输出消费」
//!
//! 帧头固定 10 字节、小端：版本 `u8`、标志 `u8`、批次序号 `u32`、负载长度 `u32`，
//! 其后是原始字节。前端据此校验版本与序号，并按长度切帧。

use super::batcher::OutputBatch;

/// 帧头字节数。
pub const HEADER_BYTES: usize = 10;

/// 当前帧版本。
pub const VERSION: u8 = 1;

/// 把一批输出编码成一帧。
pub fn encode(batch: &OutputBatch) -> Vec<u8> {
    let seq = u32::try_from(batch.seq).unwrap_or(u32::MAX);
    let len = u32::try_from(batch.len()).unwrap_or(u32::MAX);
    let mut frame = Vec::with_capacity(HEADER_BYTES + batch.len());
    frame.push(VERSION);
    frame.push(0);
    frame.extend_from_slice(&seq.to_le_bytes());
    frame.extend_from_slice(&len.to_le_bytes());
    frame.extend_from_slice(&batch.data);
    frame
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_encode_little_endian_header() {
        let batch = OutputBatch {
            seq: 0x0102_0304,
            data: b"hi".to_vec(),
        };
        let frame = encode(&batch);
        assert_eq!(frame.len(), HEADER_BYTES + 2);
        assert_eq!(frame[0], VERSION);
        assert_eq!(frame[1], 0);
        assert_eq!(&frame[2..6], &[0x04, 0x03, 0x02, 0x01]);
        assert_eq!(&frame[6..10], &[0x02, 0x00, 0x00, 0x00]);
        assert_eq!(&frame[10..], b"hi");
    }

    #[test]
    fn should_carry_large_payload_length() {
        let data = vec![7u8; 128 * 1024];
        let batch = OutputBatch { seq: 9, data };
        let frame = encode(&batch);
        let len = u32::from_le_bytes([frame[6], frame[7], frame[8], frame[9]]);
        assert_eq!(usize::try_from(len).expect("长度可转换"), 128 * 1024);
        assert_eq!(frame.len(), HEADER_BYTES + 128 * 1024);
    }
}
