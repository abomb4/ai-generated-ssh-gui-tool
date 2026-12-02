// Ref: TASK-0024 / FR-014、FR-036（会话视图与标签读同一份状态）
import { describe, expect, it } from 'vitest';

import { createGroup } from '../../layout/tree';
import type { SessionTab } from '../../../stores/sessions';
import type { ConnectionView } from '../../../types/generated/ConnectionView';
import {
  commandFirstLine,
  focusTabKey,
  formatClock,
  phaseLabelKey,
  sessionRows,
} from './models';

function tab(key: string, connId: string, phase: SessionTab['phase']): SessionTab {
  return {
    key,
    connId,
    title: `连接 ${connId}`,
    ordinal: 1,
    sessionId: null,
    reconnectTick: 0,
    phase,
    exit: null,
    notice: null,
    algoRisk: [],
    suspect: false,
  };
}

function connection(id: string, user: string, tunnels: number): ConnectionView {
  return {
    id,
    name: `连接 ${id}`,
    host: '10.0.0.1',
    port: 22,
    user,
    group_id: null,
    color: null,
    auth_kind: 'password',
    tunnel_count: tunnels,
    order: 0,
    updated_at: 0,
    last_used_at: null,
  };
}

describe('会话视图派生', () => {
  it('shouldMapPhasesToFourStates', () => {
    expect(phaseLabelKey('resolving')).toBe('session.connecting');
    expect(phaseLabelKey('pty')).toBe('session.connecting');
    expect(phaseLabelKey('ready')).toBe('session.connected');
    expect(phaseLabelKey('failed')).toBe('session.failed');
    expect(phaseLabelKey('closed')).toBe('session.disconnected');
  });

  it('shouldJoinConnectionFactsAndKeepActiveFlag', () => {
    const rows = sessionRows(
      [tab('t1', 'c1', 'ready'), tab('t2', 'gone', 'failed')],
      [connection('c1', 'root', 2)],
      't2',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      user: 'root',
      tunnels: 2,
      active: false,
      phaseKey: 'session.connected',
    });
    expect(rows[1]).toMatchObject({ user: '', tunnels: 0, active: true });
  });
});

describe('布局派生', () => {
  it('shouldReturnActiveTabOfFocusGroup', () => {
    const root = createGroup('g', ['t1', 't2']);
    expect(focusTabKey(root, 'g')).toBe('t1');
    expect(focusTabKey(root, 'missing')).toBeNull();
  });
});

describe('命令与时间格式化', () => {
  it('shouldTakeFirstLineOfMultilineCommand', () => {
    expect(commandFirstLine('uptime')).toBe('uptime');
    expect(commandFirstLine('cd /opt\nls -al')).toBe('cd /opt');
    expect(commandFirstLine('')).toBe('');
  });

  it('shouldFormatClockWithTwoDigitParts', () => {
    const time = new Date(2026, 0, 2, 3, 4, 5).getTime();
    expect(formatClock(time)).toBe('03:04:05');
  });
});
