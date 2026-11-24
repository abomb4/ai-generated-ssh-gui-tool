// 命令网关：唯一的 IPC 入口，调用后立即做边界校验。
// Ref: TASK-0004 / DD-0001 5.4 API-114、5.1「跨层命令」
//
// 命令名与 Rust 侧的 `#[tauri::command]` 一一对应；入参键用 camelCase，
// Tauri 会映射到 Rust 的 snake_case 参数。

import { invoke } from '@tauri-apps/api/core';

import type { AppInfo } from '../types/generated/AppInfo';
import type { ConfigSnapshot } from '../types/generated/ConfigSnapshot';
import type { Connection } from '../types/generated/Connection';
import type { ConnectionView } from '../types/generated/ConnectionView';
import type { CredentialKind } from '../types/generated/CredentialKind';
import type { PrefsSnapshot } from '../types/generated/PrefsSnapshot';
import {
  parseAppInfo,
  parseConfigSnapshot,
  parseConnection,
  parseConnectionViews,
  parsePrefsSnapshot,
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
