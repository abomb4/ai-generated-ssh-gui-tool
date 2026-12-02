// 命令发送与快捷命令发送的纯逻辑：范围挑选、失败归因、结果聚合与记录筛选。
// Ref: TASK-0027 / FR-023、FR-024、DD-0001 4.3.5「快捷命令的发送语义」、API-019、TP-057、TP-060
//
// 真正的写入由调用方经 `sessionSendText` 执行；本文件不触碰 IPC，只把「发给谁」
// 与「结果怎么记」算成纯数据，便于脱离界面单测。

import type { SendFailure, SendRecord, SendRecordInput, SendScope } from '../stores/sendlog';
import type { SessionTab } from '../stores/sessions';
import type { SessionPhase } from '../types/generated/SessionPhase';
import { phaseLabelKey } from './panels/views/models';

/** 整批发送被拦下时的文案键；与 `send.blocked.*` 文案表一一对应。 */
export type SendBlockKey =
  | 'send.blocked.noFocus'
  | 'send.blocked.notReady'
  | 'send.blocked.noReady';

/** 被跳过的会话与它当时的相位。 */
export interface SkippedSession {
  /** 会话标签 */
  readonly tab: SessionTab;
  /** 发送时的相位 */
  readonly phase: SessionPhase;
}

/** 一次发送计划：要么整批拦下，要么给出目标与非就绪明细。 */
export type SendPlan =
  | {
      /** 整批拦下，不产生任何写入 */
      readonly kind: 'blocked';
      /** 禁用原因文案键 */
      readonly blockedKey: SendBlockKey;
      /** 当前会话未就绪时的相位；其余拦下原因为 `null` */
      readonly phase: SessionPhase | null;
    }
  | {
      /** 可以发送 */
      readonly kind: 'send';
      /** 写入目标，全部为 `ready` */
      readonly targets: readonly SessionTab[];
      /** 范围内非 `ready` 的会话，进入失败明细 */
      readonly skipped: readonly SkippedSession[];
    };

/** 单个会话的发送结果，供聚合使用。 */
export interface SendAttempt {
  /** 会话展示名 */
  readonly session: string;
  /** 是否写入成功 */
  readonly ok: boolean;
  /** 失败原因；成功时为空串 */
  readonly reason: string;
  /** 该会话处于可疑静默态 */
  readonly suspect: boolean;
}

/** 发送记录的范围筛选值；`any` 表示不筛选，避免与范围值 `all` 混淆。 */
export type SendLogFilter = 'any' | SendScope;

/** 会话可写入的唯一判据：相位为 `ready` 且已拿到后端会话标识。 */
function isReady(tab: SessionTab): boolean {
  return tab.phase === 'ready' && tab.sessionId !== null;
}

/**
 * 按范围挑选发送目标。
 *
 * @param tabs 当前窗口的全部会话标签
 * @param scope 发送范围：当前聚焦会话或全部已连接会话
 * @param focusKey 当前聚焦会话的标签键；没有时为 `null`
 * @returns 发送计划；范围 `all` 时非 `ready` 会话进入 `skipped`
 */
export function planSend(
  tabs: readonly SessionTab[],
  scope: SendScope,
  focusKey: string | null,
): SendPlan {
  if (scope === 'current') {
    const tab = tabs.find((item) => item.key === focusKey);
    if (tab === undefined) {
      return { kind: 'blocked', blockedKey: 'send.blocked.noFocus', phase: null };
    }
    if (!isReady(tab)) {
      return { kind: 'blocked', blockedKey: 'send.blocked.notReady', phase: tab.phase };
    }
    return { kind: 'send', targets: [tab], skipped: [] };
  }
  const targets = tabs.filter(isReady);
  const skipped = tabs
    .filter((tab) => !isReady(tab))
    .map((tab) => ({ tab, phase: tab.phase }));
  if (targets.length === 0) {
    return { kind: 'blocked', blockedKey: 'send.blocked.noReady', phase: null };
  }
  return { kind: 'send', targets, skipped };
}

/**
 * 生成非 `ready` 会话的失败原因文本。
 *
 * @param phase 会话相位
 * @param translate 文案取用函数；注入以便单测
 * @returns 形如「会话未就绪（连接中）」的原因
 */
export function notReadyReason(
  phase: SessionPhase,
  translate: (key: string) => string,
): string {
  const state = translate(phaseLabelKey(phase));
  return translate('send.reason.notReady').replace('{state}', state);
}

/**
 * 把逐会话结果聚合成一条发送记录。
 *
 * @param scope 发送范围
 * @param command 命令全文
 * @param attempts 逐会话结果，顺序即会话顺序
 * @returns 可直接写入 `useSendLogStore` 的记录字段；无失败时 `failures` 为空数组
 */
export function aggregateSend(
  scope: SendScope,
  command: string,
  attempts: readonly SendAttempt[],
): SendRecordInput {
  const failures: SendFailure[] = [];
  const suspects: string[] = [];
  let delivered = 0;
  for (const attempt of attempts) {
    if (!attempt.ok) {
      failures.push({ session: attempt.session, reason: attempt.reason });
      continue;
    }
    delivered += 1;
    if (attempt.suspect) {
      suspects.push(attempt.session);
    }
  }
  return { scope, command, delivered, failures, suspects };
}

/**
 * 按范围筛选发送记录。
 *
 * @param records 记录列表，最新在前
 * @param filter 筛选值；`any` 表示不筛选
 * @returns 符合筛选的记录；不修改入参
 */
export function filterRecords(
  records: readonly SendRecord[],
  filter: SendLogFilter,
): SendRecord[] {
  if (filter === 'any') {
    return [...records];
  }
  return records.filter((record) => record.scope === filter);
}
