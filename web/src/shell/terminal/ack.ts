// ack 节流：按动画帧发送累计位点，待写队列过大时停发。
// Ref: TASK-0006 / FR-014、DD-0001 4.3.3「输出消费」、TP-027
//
// 位点语义与后端一致：`seq` 是已写进终端的最大批序号，`bytes` 是该点之前的累计字节数。
// 每个动画帧最多发一次；没有新进度不发；待写队列超过 1MB 时停发，回落后恢复。

/** 待写队列上限，超过即停 ack，把压力回传后端。 */
export const ACK_QUEUE_LIMIT_BYTES = 1024 * 1024;

/** 一次累计确认位点。 */
export interface AckPoint {
  /** 已确认的最大批序号 */
  readonly seq: number;
  /** 该点之前的累计已确认字节数 */
  readonly bytes: number;
}

/** 累计 ack 账本。 */
export class AckTracker {
  private queuedBytes = 0;
  private writtenSeq = 0;
  private writtenBytes = 0;
  private ackedSeq = 0;
  private ackedBytes = 0;

  /** 收到一帧，计入待写队列。 */
  enqueue(_seq: number, bytes: number): void {
    this.queuedBytes += bytes;
  }

  /** 一帧写进终端，移出待写队列并推进位点。 */
  written(seq: number, bytes: number): void {
    this.queuedBytes = Math.max(0, this.queuedBytes - bytes);
    if (seq > this.writtenSeq) {
      this.writtenSeq = seq;
    }
    this.writtenBytes += bytes;
  }

  /** 当前待写字节数。 */
  pending(): number {
    return this.queuedBytes;
  }

  /**
   * 取本帧要发送的位点。
   *
   * 返回 `null` 表示本帧不发：队列超限、或没有新进度。
   */
  take(): AckPoint | null {
    if (this.queuedBytes > ACK_QUEUE_LIMIT_BYTES) {
      return null;
    }
    if (this.writtenSeq <= this.ackedSeq) {
      return null;
    }
    this.ackedSeq = this.writtenSeq;
    this.ackedBytes = this.writtenBytes;
    return { seq: this.ackedSeq, bytes: this.ackedBytes };
  }
}
