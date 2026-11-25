// 输出帧解析：10 字节小端头 + 原始字节。
// Ref: TASK-0006 / FR-014、DD-0001 3.4「字节序」、4.3.3「输出消费」、TP-026
//
// 头布局：版本 u8、标志 u8、批次序号 u32、负载长度 u32。
// 容错口径：错版本、长度短于帧头、声明长度不完整、声明长度超上限的帧一律丢弃并计数，
// 不抛异常，后续帧继续消费。

/** 帧头字节数。 */
export const HEADER_BYTES = 10;

/** 当前帧版本。 */
export const VERSION = 1;

/** 单帧负载上限，与后端批次上限一致（256KB）。 */
export const MAX_PAYLOAD_BYTES = 256 * 1024;

/** 一帧解析结果。 */
export interface DecodedFrame {
  /** 批次序号 */
  readonly seq: number;
  /** 负载，指向输入缓冲的切片 */
  readonly payload: Uint8Array;
}

/** 解析结果。 */
export interface ParseResult {
  /** 完整帧，按到达顺序 */
  readonly frames: DecodedFrame[];
  /** 未消费完的尾部字节，留待下一批拼帧 */
  readonly rest: Uint8Array;
  /** 本次丢弃的异常帧数量 */
  readonly dropped: number;
}

/**
 * 从缓冲里尽可能多地解析帧。
 *
 * 返回的 `rest` 是尚未完整的尾部，调用方应保留并与下一次收到的字节拼接。
 */
export function parseFrames(buffer: Uint8Array): ParseResult {
  const frames: DecodedFrame[] = [];
  let offset = 0;
  let dropped = 0;

  while (buffer.byteLength - offset >= HEADER_BYTES) {
    const view = new DataView(buffer.buffer, buffer.byteOffset + offset, HEADER_BYTES);
    const version = view.getUint8(0);
    const seq = view.getUint32(2, true);
    const length = view.getUint32(6, true);

    if (version !== VERSION) {
      // 版本不符时长度仍可信，按声明长度整帧跳过，继续解析后续帧。
      dropped += 1;
      const skip = length <= MAX_PAYLOAD_BYTES ? HEADER_BYTES + length : HEADER_BYTES;
      offset = Math.min(buffer.byteLength, offset + skip);
      continue;
    }
    if (length > MAX_PAYLOAD_BYTES) {
      // 长度不可信，无法定位下一帧，丢弃剩余字节并等下一批。
      dropped += 1;
      offset = buffer.byteLength;
      break;
    }
    if (buffer.byteLength - offset - HEADER_BYTES < length) {
      break;
    }

    const start = offset + HEADER_BYTES;
    frames.push({ seq, payload: buffer.subarray(start, start + length) });
    offset = start + length;
  }

  return {
    frames,
    rest: buffer.subarray(offset),
    dropped,
  };
}
