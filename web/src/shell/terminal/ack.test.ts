// Ref: TASK-0006 / DD-0001 7.3 TP-027
import { describe, expect, it } from 'vitest';

import { ACK_QUEUE_LIMIT_BYTES, AckTracker } from './ack';

describe('AckTracker', () => {
  it('未写入终端时不应发 ack', () => {
    const tracker = new AckTracker();
    tracker.enqueue(1, 100);
    expect(tracker.take()).toBeNull();
    expect(tracker.pending()).toBe(100);
  });

  it('写入后按累计位点发一次 ack', () => {
    const tracker = new AckTracker();
    tracker.enqueue(1, 100);
    tracker.enqueue(2, 200);
    tracker.written(1, 100);
    expect(tracker.take()).toEqual({ seq: 1, bytes: 100 });
    tracker.written(2, 200);
    expect(tracker.take()).toEqual({ seq: 2, bytes: 300 });
  });

  it('没有新进度时重复调用不发 ack', () => {
    const tracker = new AckTracker();
    tracker.enqueue(1, 10);
    tracker.written(1, 10);
    expect(tracker.take()).not.toBeNull();
    expect(tracker.take()).toBeNull();
  });

  it('待写队列超过 1MB 时停发，回落后恢复', () => {
    const tracker = new AckTracker();
    tracker.enqueue(1, ACK_QUEUE_LIMIT_BYTES + 2);
    tracker.written(1, 1);
    expect(tracker.pending()).toBe(ACK_QUEUE_LIMIT_BYTES + 1);
    expect(tracker.take()).toBeNull();

    tracker.written(1, ACK_QUEUE_LIMIT_BYTES + 1);
    expect(tracker.pending()).toBe(0);
    expect(tracker.take()).toEqual({
      seq: 1,
      bytes: ACK_QUEUE_LIMIT_BYTES + 2,
    });
  });

  it('位点只前进不回退', () => {
    const tracker = new AckTracker();
    tracker.enqueue(5, 10);
    tracker.written(5, 10);
    expect(tracker.take()?.seq).toBe(5);
    tracker.enqueue(4, 10);
    tracker.written(4, 10);
    expect(tracker.take()).toBeNull();
  });
});
