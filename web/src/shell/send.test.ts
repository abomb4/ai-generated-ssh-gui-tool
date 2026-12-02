// 发送编排纯函数用例：范围挑选、失败归因、结果聚合与记录筛选。
// Ref: TASK-0027 / FR-023、FR-024、API-019、TP-057

import { describe, expect, it } from 'vitest';

import type { SendRecord } from '../stores/sendlog';
import type { SessionTab } from '../stores/sessions';
import type { SessionPhase } from '../types/generated/SessionPhase';
import { aggregateSend, filterRecords, notReadyReason, planSend } from './send';

function tab(key: string, phase: SessionPhase, suspect = false): SessionTab {
  const ready = phase === 'ready';
  return {
    key,
    connId: 'conn-1',
    title: key,
    ordinal: 1,
    sessionId: ready ? `session-${key}` : null,
    reconnectTick: 0,
    phase,
    exit: null,
    notice: null,
    algoRisk: [],
    suspect,
  };
}

/** TP-057 的会话组合：3 个可写（含 1 个可疑），1 个关闭中，1 个已断开。 */
function fiveSessions(): SessionTab[] {
  return [
    tab('a', 'ready'),
    tab('b', 'ready'),
    tab('c', 'ready', true),
    tab('d', 'closing'),
    tab('e', 'closed'),
  ];
}

function record(id: string, scope: 'current' | 'all'): SendRecord {
  return { id, time: 0, scope, command: 'uptime', delivered: 1, failures: [], suspects: [] };
}

const TEXT: Readonly<Record<string, string>> = {
  'session.connected': '已连接',
  'session.connecting': '连接中',
  'session.failed': '连接失败',
  'session.disconnected': '已断开',
  'send.reason.notReady': '会话未就绪（{state}）',
};

function translate(key: string): string {
  return TEXT[key] ?? key;
}

describe('planSend', () => {
  it('shouldBlockWithoutFocusedSession', () => {
    const plan = planSend(fiveSessions(), 'current', null);

    expect(plan).toEqual({ kind: 'blocked', blockedKey: 'send.blocked.noFocus', phase: null });
  });

  it('shouldBlockWhenFocusedSessionIsNotReady', () => {
    const plan = planSend(fiveSessions(), 'current', 'e');

    expect(plan).toEqual({
      kind: 'blocked',
      blockedKey: 'send.blocked.notReady',
      phase: 'closed',
    });
  });

  it('shouldSendOnlyToFocusedSession', () => {
    const plan = planSend(fiveSessions(), 'current', 'b');

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }
    expect(plan.targets.map((item) => item.key)).toEqual(['b']);
    expect(plan.skipped).toHaveLength(0);
  });

  it('shouldSkipNonReadySessionsWhenScopeAll', () => {
    const plan = planSend(fiveSessions(), 'all', null);

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }
    expect(plan.targets.map((item) => item.key)).toEqual(['a', 'b', 'c']);
    expect(plan.skipped.map((item) => item.tab.key)).toEqual(['d', 'e']);
  });

  it('shouldBlockWhenNoReadySessionInScope', () => {
    const plan = planSend([tab('d', 'closing'), tab('e', 'closed')], 'all', null);

    expect(plan).toEqual({ kind: 'blocked', blockedKey: 'send.blocked.noReady', phase: null });
  });
});

describe('notReadyReason', () => {
  it('shouldComposePhaseLabel', () => {
    expect(notReadyReason('closing', translate)).toBe('会话未就绪（已断开）');
    expect(notReadyReason('pty', translate)).toBe('会话未就绪（连接中）');
  });
});

describe('aggregateSend', () => {
  it('shouldCountDeliveredAndKeepFailureDetails', () => {
    const input = aggregateSend('all', 'uptime', [
      { session: '01 a', ok: true, reason: '', suspect: false },
      { session: '02 b', ok: true, reason: '', suspect: false },
      { session: '03 c', ok: true, reason: '', suspect: true },
      { session: '04 d', ok: false, reason: '会话未就绪（已断开）', suspect: false },
      { session: '05 e', ok: false, reason: '会话未就绪（已断开）', suspect: false },
    ]);

    expect(input.delivered).toBe(3);
    expect(input.failures.map((item) => item.session)).toEqual(['04 d', '05 e']);
    expect(input.failures[0]?.reason).toBe('会话未就绪（已断开）');
    expect(input.suspects).toEqual(['03 c']);
  });

  it('shouldOmitFailuresWhenAllSucceeded', () => {
    const input = aggregateSend('current', 'ls', [
      { session: '01 a', ok: true, reason: '', suspect: false },
    ]);

    expect(input.delivered).toBe(1);
    expect(input.failures).toHaveLength(0);
    expect(input.suspects).toHaveLength(0);
  });
});

describe('filterRecords', () => {
  it('shouldReturnAllRecordsWhenFilterIsAny', () => {
    const records = [record('r1', 'current'), record('r2', 'all')];

    expect(filterRecords(records, 'any')).toHaveLength(2);
  });

  it('shouldKeepOnlyMatchingScope', () => {
    const records = [record('r1', 'current'), record('r2', 'all'), record('r3', 'all')];

    expect(filterRecords(records, 'all').map((item) => item.id)).toEqual(['r2', 'r3']);
    expect(filterRecords(records, 'current').map((item) => item.id)).toEqual(['r1']);
  });

  it('shouldNotMutateInput', () => {
    const records = [record('r1', 'current')];

    filterRecords(records, 'all');

    expect(records).toHaveLength(1);
  });
});
