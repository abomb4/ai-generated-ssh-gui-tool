// 命令网关：唯一的 IPC 入口，调用后立即做边界校验。
// Ref: TASK-0004、TASK-0006、TASK-0014 / FR-014、FR-015、FR-059、FR-060、DD-0001 5.1、5.2 API-114、API-116
// Ref: TASK-0024 / FR-025、FR-027（`snippet_*` 四条命令）
// Ref: TASK-0027 / FR-023、FR-024（`session_send_text` 封装）
//
// 命令名与 Rust 侧的 `#[tauri::command]` 一一对应；入参键用 camelCase，
// Tauri 会映射到 Rust 的 snake_case 参数。

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Channel } from '@tauri-apps/api/core';

import type { AuthPayload } from '../types/generated/AuthPayload';
import type { ExitPayload } from '../types/generated/ExitPayload';
import type { HostKeyPayload } from '../types/generated/HostKeyPayload';
import type { MemorySnapshot } from '../types/generated/MemorySnapshot';
import type { SessionInfo } from '../types/generated/SessionInfo';
import type { StatePayload } from '../types/generated/StatePayload';

import type { AppInfo } from '../types/generated/AppInfo';
import type { ConfigSnapshot } from '../types/generated/ConfigSnapshot';
import type { Connection } from '../types/generated/Connection';
import type { ConnectionView } from '../types/generated/ConnectionView';
import type { CredentialKind } from '../types/generated/CredentialKind';
import type { Keybinding } from '../types/generated/Keybinding';
import type { PrefsSnapshot } from '../types/generated/PrefsSnapshot';
import type { QuickCommand } from '../types/generated/QuickCommand';
import {
  parseAppInfo,
  parseAppMem,
  parseConfigSnapshot,
  parseConnection,
  parseConnectionViews,
  parseKeybindings,
  parsePrefsSnapshot,
  parseQuickCommands,
} from './parse';

/** API-001：只读诊断信息。 */
export async function appInfo(): Promise<AppInfo> {
  return parseAppInfo(await invoke<unknown>('app_info'));
}

/** API-042：偏好快照与有效值。 */
export async function prefSnapshot(): Promise<PrefsSnapshot> {
  return parsePrefsSnapshot(await invoke<unknown>('pref_snapshot'));
}

/** API-038：配置快照。 */
export async function cfgRead(): Promise<ConfigSnapshot> {
  return parseConfigSnapshot(await invoke<unknown>('cfg_read'));
}

/** API-007：连接清单，过滤在核心层内存索引完成。 */
export async function connList(groupId: string | null, query: string): Promise<ConnectionView[]> {
  return parseConnectionViews(
    await invoke<unknown>('conn_list', { groupId, query }),
  );
}

/** API-008：取单条连接，用于编辑器回填。 */
export async function connGet(id: string): Promise<Connection> {
  return parseConnection(await invoke<unknown>('conn_get', { id }));
}

/** API-009：新建或保存连接，返回连接标识。 */
export async function connSave(connection: Connection, isNew: boolean): Promise<string> {
  const id = await invoke<unknown>('conn_save', { connection, isNew });
  if (typeof id !== 'string') {
    throw new TypeError('conn_save 必须返回字符串标识');
  }
  return id;
}

/** API-010：删除连接；`deleteCredentials` 为真时同时删除凭据。 */
export async function connDelete(id: string, deleteCredentials: boolean): Promise<void> {
  await invoke('conn_delete', { id, deleteCredentials });
}

/** API-011：移动连接到目标分组与位置。 */
export async function connMove(
  id: string,
  groupId: string | null,
  index: number,
): Promise<void> {
  await invoke('conn_move', { id, groupId, index });
}

/** API-012：复制连接，返回新标识。 */
export async function connDuplicate(id: string): Promise<string> {
  const copy = await invoke<unknown>('conn_duplicate', { id });
  if (typeof copy !== 'string') {
    throw new TypeError('conn_duplicate 必须返回字符串标识');
  }
  return copy;
}

/** API-013：最近使用的连接。 */
export async function connRecent(limit: number): Promise<ConnectionView[]> {
  return parseConnectionViews(await invoke<unknown>('conn_recent', { limit }));
}

/** API-061：用户快捷键绑定；出厂绑定由前端按注册表合并。 */
export async function keyList(): Promise<Keybinding[]> {
  return parseKeybindings(await invoke<unknown>('key_list'));
}

/** API-062：保存一个动作的绑定；组合键为空表示显式不绑定。 */
export async function keySave(binding: Keybinding): Promise<void> {
  await invoke('key_save', { binding });
}

/** API-063：删除指定动作的绑定；传空数组表示全部重置。 */
export async function keyReset(actionIds: readonly string[]): Promise<void> {
  await invoke('key_reset', { actionIds });
}

/** API-054：快捷命令数组，可按分组过滤；`group` 为 `null` 取全部。 */
export async function snippetList(group: string | null): Promise<QuickCommand[]> {
  return parseQuickCommands(await invoke<unknown>('snippet_list', { group }));
}

/** API-055：新建或保存快捷命令，返回命令标识。 */
export async function snippetSave(command: QuickCommand, isNew: boolean): Promise<string> {
  const id = await invoke<unknown>('snippet_save', { command, isNew });
  if (typeof id !== 'string') {
    throw new TypeError('snippet_save 必须返回字符串标识');
  }
  return id;
}

/** API-056：删除快捷命令；标识不存在视为成功。 */
export async function snippetDelete(id: string): Promise<void> {
  await invoke('snippet_delete', { id });
}

/** API-057：把命令移动到目标分组的指定位置。 */
export async function snippetReorder(
  id: string,
  group: string | null,
  index: number,
): Promise<void> {
  await invoke('snippet_reorder', { id, group, index });
}

/** API-050：新建分组，返回分组标识。 */
export async function groupCreate(
  parentId: string | null,
  name: string,
  index: number | null,
): Promise<string> {
  const id = await invoke<unknown>('group_create', { parentId, name, index });
  if (typeof id !== 'string') {
    throw new TypeError('group_create 必须返回字符串标识');
  }
  return id;
}

/** API-051：重命名分组。 */
export async function groupRename(id: string, name: string): Promise<void> {
  await invoke('group_rename', { id, name });
}

/** API-052：删除分组，子项上移到父级。 */
export async function groupDelete(id: string): Promise<void> {
  await invoke('group_delete', { id });
}

/** API-053：移动分组。 */
export async function groupMove(
  id: string,
  parentId: string | null,
  index: number,
): Promise<void> {
  await invoke('group_move', { id, parentId, index });
}

/** API-045：保存凭据密文。 */
export async function credStore(
  connectionId: string,
  kind: CredentialKind,
  secret: string,
): Promise<void> {
  await invoke('cred_store', { connectionId, kind, secret });
}

/** API-046：删除凭据，条目不存在视为成功。 */
export async function credDelete(connectionId: string, kind: CredentialKind): Promise<void> {
  await invoke('cred_delete', { connectionId, kind });
}

/** API-047：查询凭据存在性，不读密文。 */
export async function credExists(connectionId: string, kind: CredentialKind): Promise<boolean> {
  const exists = await invoke<unknown>('cred_exists', { connectionId, kind });
  if (typeof exists !== 'boolean') {
    throw new TypeError('cred_exists 必须返回布尔值');
  }
  return exists;
}

// ---------- 会话（API-015 至 API-026、API-066 至 API-069） ----------
// 事件载荷在进入界面前先过形状校验；类型来自 Rust 生成，不手写同构接口。

/** `session:state` 载荷。 */
export type SessionStateEvent = StatePayload;
/** `session:exit` 载荷。 */
export type SessionExitPayload = ExitPayload;
/** `session:hostkey-prompt` 载荷。 */
export type HostKeyPromptPayload = HostKeyPayload;
/** `session:auth-prompt` 载荷。 */
export type AuthPromptPayload = AuthPayload;

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(label + ' 载荷必须是对象');
  }
  return value as Record<string, unknown>;
}

function asString(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new TypeError(label + '.' + key + ' 必须是字符串');
  }
  return value;
}

function asArray(record: Record<string, unknown>, key: string, label: string): unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    throw new TypeError(label + '.' + key + ' 必须是数组');
  }
  return value;
}

/** 校验并返回 `session:state` 载荷。 */
export function parseSessionState(value: unknown): SessionStateEvent {
  const record = asRecord(value, 'session:state');
  asString(record, 'session_id', 'session:state');
  asString(record, 'phase', 'session:state');
  asString(record, 'ui_state', 'session:state');
  asArray(record, 'algo_risk', 'session:state');
  if (typeof record.suspect !== 'boolean') {
    throw new TypeError('session:state.suspect 必须是布尔值');
  }
  return value as SessionStateEvent;
}

/** 校验并返回 `session:exit` 载荷。 */
export function parseSessionExit(value: unknown): SessionExitPayload {
  const record = asRecord(value, 'session:exit');
  asString(record, 'session_id', 'session:exit');
  asString(record, 'reason', 'session:exit');
  return value as SessionExitPayload;
}

/** 校验并返回 `session:hostkey-prompt` 载荷。 */
export function parseHostKeyPrompt(value: unknown): HostKeyPromptPayload {
  const record = asRecord(value, 'session:hostkey-prompt');
  asString(record, 'session_id', 'session:hostkey-prompt');
  asString(record, 'challenge_id', 'session:hostkey-prompt');
  asString(record, 'fingerprint', 'session:hostkey-prompt');
  return value as HostKeyPromptPayload;
}

/** 校验并返回 `session:auth-prompt` 载荷。 */
export function parseAuthPrompt(value: unknown): AuthPromptPayload {
  const record = asRecord(value, 'session:auth-prompt');
  asString(record, 'session_id', 'session:auth-prompt');
  asString(record, 'challenge_id', 'session:auth-prompt');
  asArray(record, 'prompts', 'session:auth-prompt');
  return value as AuthPromptPayload;
}

/** API-015：打开会话。 */
export async function sessionOpen(
  connId: string,
  cols: number,
  rows: number,
  channel: Channel<number[]>,
): Promise<string> {
  const id = await invoke<unknown>('session_open', { connId, cols, rows, channel });
  if (typeof id !== 'string') {
    throw new TypeError('session_open 必须返回会话标识');
  }
  return id;
}

/** API-017：重建会话。 */
export async function sessionReconnect(
  id: string,
  cols: number,
  rows: number,
  channel: Channel<number[]>,
): Promise<string> {
  const opened = await invoke<unknown>('session_reconnect', { id, cols, rows, channel });
  if (typeof opened !== 'string') {
    throw new TypeError('session_reconnect 必须返回会话标识');
  }
  return opened;
}

/** API-016：关闭会话；已关闭视为成功。 */
export async function sessionClose(id: string): Promise<void> {
  await invoke('session_close', { id });
}

/**
 * API-019：向会话写入文本。
 *
 * @param id 会话标识
 * @param text 文本；空文本由宿主忽略
 * @param appendNewline 是否追加换行；命令发送栏为真，快捷命令为假
 * @returns 写入完成时兑现的 Promise
 */
export async function sessionSendText(
  id: string,
  text: string,
  appendNewline: boolean,
): Promise<void> {
  await invoke('session_send_text', { id, text, appendNewline });
}

/** API-020：改变窗口大小。 */
export async function sessionResize(id: string, cols: number, rows: number): Promise<void> {
  await invoke('session_resize', { id, cols, rows });
}

/** API-025：终端原始输入。 */
export async function termInput(id: string, data: number[]): Promise<void> {
  await invoke('term_input', { id, data });
}

/** API-026：确认输出位点。 */
export async function termAck(id: string, seq: number, bytes: number): Promise<void> {
  await invoke('term_ack', { id, seq, bytes });
}

/** API-023：提交主机密钥确认。 */
export async function sessionHostkeyReply(
  id: string,
  challengeId: string,
  accept: boolean,
  remember: boolean,
): Promise<void> {
  await invoke('session_hostkey_reply', { id, challengeId, accept, remember });
}

/** API-022：提交一轮质询应答。 */
export async function sessionAuthReply(
  id: string,
  challengeId: string,
  answers: string[],
): Promise<void> {
  await invoke('session_auth_reply', { id, challengeId, answers });
}

/** API-018：会话快照数组。 */
export function sessionList(): Promise<SessionInfo[]> {
  return invoke<SessionInfo[]>('session_list');
}

/** 订阅 `session:state`，载荷先校验再交给界面。 */
export function onSessionState(handler: (payload: SessionStateEvent) => void): Promise<() => void> {
  return listen<unknown>('session:state', (event) => {
    handler(parseSessionState(event.payload));
  });
}

/** 订阅 `session:exit`。 */
export function onSessionExit(handler: (payload: SessionExitPayload) => void): Promise<() => void> {
  return listen<unknown>('session:exit', (event) => {
    handler(parseSessionExit(event.payload));
  });
}

/** 订阅 `session:hostkey-prompt`。 */
export function onHostKeyPrompt(
  handler: (payload: HostKeyPromptPayload) => void,
): Promise<() => void> {
  return listen<unknown>('session:hostkey-prompt', (event) => {
    handler(parseHostKeyPrompt(event.payload));
  });
}

/** 订阅 `session:auth-prompt`。 */
export function onAuthPrompt(handler: (payload: AuthPromptPayload) => void): Promise<() => void> {
  return listen<unknown>('session:auth-prompt', (event) => {
    handler(parseAuthPrompt(event.payload));
  });
}

/** 订阅 `app:mem`，载荷先校验再交给界面。 */
export function onAppMem(handler: (payload: MemorySnapshot) => void): Promise<() => void> {
  return listen<unknown>('app:mem', (event) => {
    handler(parseAppMem(event.payload));
  });
}

// ---------- 确认对话框（API-118，系统原生消息框） ----------

/** API-118 的入参：确认对话框的文案。 */
export interface ConfirmInput {
  readonly title: string;
  readonly message: string;
  readonly confirmText: string;
  readonly cancelText: string;
}

/** API-118：弹系统原生确认对话框；用户点确认返回 `true`，取消或关闭返回 `false`。 */
export async function dialogConfirm(input: ConfirmInput): Promise<boolean> {
  const confirmed = await invoke<unknown>('confirm_dialog', {
    title: input.title,
    message: input.message,
    confirmText: input.confirmText,
    cancelText: input.cancelText,
  });
  if (typeof confirmed !== 'boolean') {
    throw new TypeError('confirm_dialog 必须返回布尔值');
  }
  return confirmed;
}
