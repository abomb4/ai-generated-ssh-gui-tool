// 会话命令与事件入口（API-015 至 API-026、API-066 至 API-069）。
// Ref: TASK-0006 / DD-0001 5.1、4.3.3「输出消费」
//
// 输出走每会话一个 Channel：载荷是 Rust 侧编码好的帧（10 字节小端头 + 原始字节）。
// 事件载荷字段与 Rust 结构体同名（snake_case），不做二次改名。

import { invoke } from '@tauri-apps/api/core';
import type { Channel } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

import type { AppError } from '../types/generated/AppError';

/** 会话相位，与 Rust `SessionPhase` 的序列化取值一致。 */
export type SessionPhase =
  | 'resolving'
  | 'tcp'
  | 'handshake'
  | 'auth'
  | 'pty'
  | 'ready'
  | 'closing'
  | 'closed'
  | 'failed';

/** 界面四态。 */
export type SessionUiState = 'connecting' | 'connected' | 'disconnected' | 'failed';

/** 结束类型。 */
export type SessionExit = 'user' | 'remote-normal' | 'remote-abnormal' | 'error';

/** `session:state` 载荷。 */
export interface SessionStateEvent {
  readonly session_id: string;
  readonly phase: SessionPhase;
  readonly ui_state: SessionUiState;
  readonly exit: SessionExit | null;
  readonly error: AppError | null;
  readonly algo_risk: string[];
  readonly suspect: boolean;
}

/** `session:exit` 载荷。 */
export interface SessionExitEvent {
  readonly session_id: string;
  readonly exit: SessionExit | null;
  readonly reason: string;
}

/** `session:hostkey-prompt` 载荷。 */
export interface HostKeyPromptEvent {
  readonly session_id: string;
  readonly challenge_id: string;
  readonly host: string;
  readonly port: number;
  readonly algorithm: string;
  readonly fingerprint: string;
  readonly changed: boolean;
}

/** `session:auth-prompt` 载荷里的单个提示。 */
export interface AuthPromptItem {
  readonly text: string;
  readonly echo: boolean;
}

/** `session:auth-prompt` 载荷。 */
export interface AuthPromptEvent {
  readonly session_id: string;
  readonly challenge_id: string;
  readonly name: string;
  readonly instructions: string;
  readonly prompts: AuthPromptItem[];
}

/** API-015：打开会话；返回时会话正在建立，失败经事件回传。 */
export async function sessionOpen(
  connId: string,
  cols: number,
  rows: number,
  channel: Channel<number[]>,
): Promise<string> {
  return invoke<string>('session_open', { connId, cols, rows, channel });
}

/** API-017：重建会话，返回新会话标识。 */
export async function sessionReconnect(
  id: string,
  cols: number,
  rows: number,
  channel: Channel<number[]>,
): Promise<string> {
  return invoke<string>('session_reconnect', { id, cols, rows, channel });
}

/** API-016：关闭会话；已关闭视为成功。 */
export async function sessionClose(id: string): Promise<void> {
  await invoke('session_close', { id });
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
  await invoke('session_hostkey_reply', {
    id,
    challengeId,
    accept,
    remember,
  });
}

/** API-022：提交一轮质询应答。 */
export async function sessionAuthReply(
  id: string,
  challengeId: string,
  answers: string[],
): Promise<void> {
  await invoke('session_auth_reply', { id, challengeId, answers });
}

/** 订阅 `session:state`。 */
export function onSessionState(
  handler: (event: SessionStateEvent) => void,
): Promise<() => void> {
  return listen<SessionStateEvent>('session:state', (event) => {
    handler(event.payload);
  });
}

/** 订阅 `session:exit`。 */
export function onSessionExit(handler: (event: SessionExitEvent) => void): Promise<() => void> {
  return listen<SessionExitEvent>('session:exit', (event) => {
    handler(event.payload);
  });
}

/** 订阅 `session:hostkey-prompt`。 */
export function onHostKeyPrompt(
  handler: (event: HostKeyPromptEvent) => void,
): Promise<() => void> {
  return listen<HostKeyPromptEvent>('session:hostkey-prompt', (event) => {
    handler(event.payload);
  });
}

/** 订阅 `session:auth-prompt`。 */
export function onAuthPrompt(handler: (event: AuthPromptEvent) => void): Promise<() => void> {
  return listen<AuthPromptEvent>('session:auth-prompt', (event) => {
    handler(event.payload);
  });
}
