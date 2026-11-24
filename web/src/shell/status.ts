// 状态栏字段的取值规则（纯函数，可单测）。
// Ref: TASK-0004 / DD-0001 4.3.5「状态栏」
//
// 字段顺序固定，无值时显示占位符而不是隐藏，避免宽度跳动。会话相关的六项在
// S3 接入会话状态后填真值，本切片一律占位。

import type { AppInfo } from '../types/generated/AppInfo';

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
] as const;

export type StatusKey = (typeof STATUS_KEYS)[number];

export interface StatusField {
  readonly key: StatusKey;
  readonly value: string;
}

export interface StatusInput {
  readonly info: AppInfo | null;
}

/** 默认布局下没有会话，隧道与分屏计数取出厂值。 */
const NO_TUNNELS = '0 / 0';
const DEFAULT_SPLIT = '1 / 1';
const NO_TABS = '0';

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
  ];
}
