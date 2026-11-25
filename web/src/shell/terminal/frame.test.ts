// Ref: TASK-0006 / DD-0001 7.3 TP-026
import { describe, expect, it } from 'vitest';

import { HEADER_BYTES, MAX_PAYLOAD_BYTES, VERSION, parseFrames } from './frame';

function frame(seq: number, payload: Uint8Array, version = VERSION): Uint8Array {
  const buffer = new Uint8Array(HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer.buffer);
  view.setUint8(0, version);
  view.setUint8(1, 0);
  view.setUint32(2, seq, true);
  view.setUint32(6, payload.byteLength, true);
  buffer.set(payload, HEADER_BYTES);
  return buffer;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

describe('parseFrames', () => {
  it('应解析连续多帧并保留顺序', () => {
    const buffer = concat([
      frame(1, new TextEncoder().encode('hello')),
      frame(2, new TextEncoder().encode('world')),
    ]);
    const result = parseFrames(buffer);
    expect(result.frames.map((item) => item.seq)).toEqual([1, 2]);
    const second = result.frames[1];
    if (second === undefined) {
      throw new Error('缺少第二帧');
    }
    expect(new TextDecoder().decode(second.payload)).toBe('world');
    expect(result.rest.byteLength).toBe(0);
    expect(result.dropped).toBe(0);
  });

  it('应保留不完整的尾帧等待下一批', () => {
    const whole = frame(7, new TextEncoder().encode('abcdef'));
    const result = parseFrames(whole.subarray(0, HEADER_BYTES + 2));
    expect(result.frames).toHaveLength(0);
    expect(result.rest.byteLength).toBe(HEADER_BYTES + 2);
  });

  it('应丢弃版本不符的帧', () => {
    const result = parseFrames(frame(1, new Uint8Array([1]), 2));
    expect(result.frames).toHaveLength(0);
    expect(result.dropped).toBe(1);
  });

  it('坏帧之后应能恢复解析后续好帧', () => {
    const bad = frame(9, new Uint8Array([1]), 7);
    const good = frame(10, new TextEncoder().encode('ok'));
    const result = parseFrames(concat([bad, good]));
    expect(result.dropped).toBe(1);
    expect(result.frames.map((item) => item.seq)).toContain(10);
    expect(result.rest.byteLength).toBe(0);
  });

  it('应丢弃声明长度超上限的帧', () => {
    const buffer = new Uint8Array(HEADER_BYTES);
    const view = new DataView(buffer.buffer);
    view.setUint8(0, VERSION);
    view.setUint32(6, MAX_PAYLOAD_BYTES + 1, true);
    const result = parseFrames(buffer);
    expect(result.frames).toHaveLength(0);
    expect(result.dropped).toBe(1);
  });

  it('应容忍不足一个帧头的尾部', () => {
    const result = parseFrames(new Uint8Array(3));
    expect(result.frames).toHaveLength(0);
    expect(result.rest.byteLength).toBe(3);
    expect(result.dropped).toBe(0);
  });
});
