// 面板视图的派生数据（纯函数，可单测）。
// Ref: TASK-0024 / FR-014、FR-024、FR-036、DD-0001 4.3.5「各视图的交互要点」
//
// 视图只做展示：会话状态来自 `stores/sessions.ts`，连接资料来自 `stores/connections.ts`，
// 本文件只把两者拼成行，不缓存、不回写。

import type { SessionPhase } from '../../../types/generated/SessionPhase';
import type { ConnectionView } from '../../../types/generated/ConnectionView';
import type { SessionTab } from '../../../stores/sessions';
import { findGroup } from '../../layout/tree';
import type { LayoutNode } from '../../layout/tree';

/** 会话视图的一行。 */
export interface SessionRow {
  /** 标签本地键 */
  readonly key: string;
  /** 标签展示名，两位序号 + 连接名 */
  readonly label: string;
  /** 连接名 */
  readonly title: string;
  /** 用户名；连接已删除时为空串 */
  readonly user: string;
  /** 已启用隧道条数；连接已删除时为 0 */
  readonly tunnels: number;
  /** 会话相位 */
  readonly phase: SessionPhase;
  /** 相位文案键 */
  readonly phaseKey: string;
  /** 是否为当前激活标签 */
  readonly active: boolean;
  /** 已连续静默达到阈值 */
  readonly suspect: boolean;
}

/** 会话行序号补零位数；序号与连接名的展示口径以此为准。 */
const ORDINAL_DIGITS = 2;

/** 时间格式中时、分、秒各自的补零位数。 */
const CLOCK_DIGITS = 2;

/** 连接中相位：`resolving` 至 `pty` 统一显示为「连接中」。 */
const CONNECTING_PHASES: ReadonlySet<SessionPhase> = new Set<SessionPhase>([
  'resolving',
  'tcp',
  'handshake',
  'auth',
  'pty',
]);

/**
 * 取相位文案键。
 *
 * @param phase 会话相位
 * @returns 四态文案键之一
 */
export function phaseLabelKey(phase: SessionPhase): string {
  if (CONNECTING_PHASES.has(phase)) {
    return 'session.connecting';
  }
  if (phase === 'ready') {
    return 'session.connected';
  }
  if (phase === 'failed') {
    return 'session.failed';
  }
  return 'session.disconnected';
}

/** 连接串：名称与用户名、隧道数。 */
function userOf(connections: readonly ConnectionView[], connId: string): string {
  const found = connections.find((row) => row.id === connId);
  return found?.user ?? '';
}

function tunnelsOf(connections: readonly ConnectionView[], connId: string): number {
  const found = connections.find((row) => row.id === connId);
  return found?.tunnel_count ?? 0;
}

/**
 * 由标签与连接资料生成会话视图的行。
 *
 * @param tabs 标签列表，顺序即显示顺序
 * @param connections 连接视图，用于补用户名与隧道数
 * @param activeKey 当前激活标签键
 * @returns 会话视图行
 */
export function sessionRows(
  tabs: readonly SessionTab[],
  connections: readonly ConnectionView[],
  activeKey: string | null,
): SessionRow[] {
  return tabs.map((tab) => ({
    key: tab.key,
    label: String(tab.ordinal).padStart(ORDINAL_DIGITS, '0') + ' ' + tab.title,
    title: tab.title,
    user: userOf(connections, tab.connId),
    tunnels: tunnelsOf(connections, tab.connId),
    phase: tab.phase,
    phaseKey: phaseLabelKey(tab.phase),
    active: tab.key === activeKey,
    suspect: tab.suspect,
  }));
}

/**
 * 取焦点分屏的激活标签键。
 *
 * @param root 布局根
 * @param focusGroupId 焦点分屏标识
 * @returns 激活标签键；没有标签时为 `null`
 */
export function focusTabKey(root: LayoutNode, focusGroupId: string): string | null {
  const group = findGroup(root, focusGroupId);
  return group?.activeTab ?? null;
}

/**
 * 取命令首行；空内容返回空串。
 *
 * @param command 命令全文
 * @returns 第一行
 */
export function commandFirstLine(command: string): string {
  const [first] = command.split(/\r?\n/);
  return first ?? '';
}

/**
 * 把时间格式化为 `HH:MM:SS`，供发送记录与通知列表显示。
 *
 * @param time UTC 毫秒时间戳
 * @returns 本地时区的 24 小时制时间
 */
export function formatClock(time: number): string {
  const date = new Date(time);
  const hours = String(date.getHours()).padStart(CLOCK_DIGITS, '0');
  const minutes = String(date.getMinutes()).padStart(CLOCK_DIGITS, '0');
  const seconds = String(date.getSeconds()).padStart(CLOCK_DIGITS, '0');
  return hours + ':' + minutes + ':' + seconds;
}
