// 状态栏字段的取值规则（纯函数，可单测）。
// Ref: TASK-0004 / DD-0001 4.3.5「状态栏」；TASK-0014 / FR-059、FR-060
//
// 字段顺序固定，无值时显示占位符而不是隐藏，避免宽度跳动。会话相关的六项在
// S3 接入会话状态后填真值，本切片一律占位；总内存项由 `app:mem` 事件驱动。

import type { AppInfo } from '../types/generated/AppInfo';
import type { MemorySnapshot } from '../types/generated/MemorySnapshot';

/** 字段标识；文案键为 `status.<key>`。 */
export const STATUS_KEYS = [
  'connection',
  'encoding',
  'terminalSize',
  'latency',
  'tunnels',
  'split',
  'tabCount',
  'terminalTheme',
  'portable',
  'dataDir',
  'totalMemory',
] as const;

export type StatusKey = (typeof STATUS_KEYS)[number];

export interface StatusField {
  readonly key: StatusKey;
  readonly value: string;
  /** 连续采样失败达到阈值，字段置灰 */
  readonly stale?: boolean;
  /** 悬停提示；无提示时不设置 */
  readonly title?: string;
}

export interface StatusInput {
  readonly info: AppInfo | null;
  /** 最近一帧内存快照；未收到事件时为 null */
  readonly mem: MemorySnapshot | null;
  /** 最近一次成功的内存快照；失败时用于保留显示值 */
  readonly lastOk: MemorySnapshot | null;
  /** 连续失败帧数 */
  readonly failStreak: number;
}

/** 默认布局下没有会话，隧道与分屏计数取出厂值。 */
const NO_TUNNELS = '0 / 0';
const DEFAULT_SPLIT = '1 / 1';
const NO_TABS = '0';
const BYTES_PER_MIB = 1024 * 1024;

/** 连续失败达到此值时置灰，见 FR-059。 */
export const MEMORY_FAIL_LIMIT = 6;

/** 固定 MB、保留一位小数；超过 1GB 也不换算。 */
export function formatMemory(bytes: number): string {
  return (bytes / BYTES_PER_MIB).toFixed(1) + ' MB';
}

export function statusFields(
  input: StatusInput,
  translate: (key: string) => string,
): StatusField[] {
  const placeholder = translate('value.placeholder');
  const { info } = input;

  return [
    { key: 'connection', value: placeholder },
    { key: 'encoding', value: placeholder },
    { key: 'terminalSize', value: placeholder },
    { key: 'latency', value: placeholder },
    { key: 'tunnels', value: NO_TUNNELS },
    { key: 'split', value: DEFAULT_SPLIT },
    { key: 'tabCount', value: NO_TABS },
    { key: 'terminalTheme', value: placeholder },
    {
      key: 'portable',
      value:
        info === null
          ? placeholder
          : translate(info.build_flavor === 'portable' ? 'value.portable' : 'value.standard'),
    },
    { key: 'dataDir', value: info?.config_dir ?? placeholder },
    memoryField(input, translate),
  ];
}

function memoryField(
  input: StatusInput,
  translate: (key: string) => string,
): StatusField {
  const { mem, lastOk, failStreak } = input;
  if (mem === null) {
    return { key: 'totalMemory', value: translate('value.placeholder') };
  }
  if (mem.status === 'unsupported') {
    return { key: 'totalMemory', value: translate('status.memUnsupported') };
  }

  const value =
    lastOk === null ? translate('value.placeholder') : formatMemory(lastOk.total_bytes);
  if (failStreak >= MEMORY_FAIL_LIMIT) {
    return { key: 'totalMemory', value, stale: true, title: translate('status.memFailed') };
  }
  if (lastOk === null) {
    return { key: 'totalMemory', value };
  }
  return { key: 'totalMemory', value, title: memoryTitle(lastOk, translate) };
}

function memoryTitle(
  snapshot: MemorySnapshot,
  translate: (key: string) => string,
): string {
  const self = translate('status.memSelf') + ' ' + formatMemory(snapshot.self_bytes);
  const webview = translate('status.memWebview') + ' ' + formatMemory(snapshot.webview_bytes);
  const count = translate('status.memProcesses');
  return self + ' / ' + webview + '（' + String(snapshot.process_count) + ' ' + count + '）';
}
