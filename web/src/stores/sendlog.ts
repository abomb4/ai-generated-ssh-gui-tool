// 发送记录切片：命令发送的结果汇总，供「发送记录」视图回看。
// Ref: TASK-0024 / FR-024、DD-0001 4.3.5「各视图的交互要点」
// Ref: TASK-0027 / FR-024、TP-057、TP-060（可疑标注字段）
//
// 写入方是命令发送栏（PU-020）；本切片只按运行期记忆、不落盘，
// 每次发送聚合为一条记录，失败项逐条带会话名与原因。

import { create } from 'zustand';

import { createIdGenerator } from '../util/id';

/** 发送范围：当前聚焦会话，或当前窗口内全部已连接会话。 */
export type SendScope = 'current' | 'all';

/** 单个会话的发送失败明细。 */
export interface SendFailure {
  /** 会话显示名 */
  readonly session: string;
  /** 失败原因 */
  readonly reason: string;
}

/** 一条发送记录。 */
export interface SendRecord {
  readonly id: string;
  /** 发送时间，UTC 毫秒 */
  readonly time: number;
  readonly scope: SendScope;
  /** 命令全文；列表只显示首行 */
  readonly command: string;
  /** 送达的会话数 */
  readonly delivered: number;
  /** 未送达明细；空数组表示全部成功 */
  readonly failures: readonly SendFailure[];
  /** 已送达但处于可疑静默态的会话名；空数组表示没有可疑会话 */
  readonly suspects: readonly string[];
}

/** 追加记录时由调用方提供的字段；标识与时间由切片补齐。 */
export type SendRecordInput = Omit<SendRecord, 'id' | 'time'>;

/** 发送记录保留条数；超出后丢弃最早的一条。 */
const SEND_RECORD_LIMIT = 200;

interface SendLogState {
  /** 记录，最新在前 */
  readonly records: SendRecord[];
  readonly append: (input: SendRecordInput) => void;
  readonly clear: () => void;
}

const nextRecordId = createIdGenerator('send');

export const useSendLogStore = create<SendLogState>((set) => ({
  records: [],
  append: (input) => {
    const record: SendRecord = {
      id: nextRecordId.next(),
      time: Date.now(),
      scope: input.scope,
      command: input.command,
      delivered: input.delivered,
      failures: input.failures,
      suspects: input.suspects,
    };
    set((state) => ({ records: [record, ...state.records].slice(0, SEND_RECORD_LIMIT) }));
  },
  clear: () => {
    set({ records: [] });
  },
}));
