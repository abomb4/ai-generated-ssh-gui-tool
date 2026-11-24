// 错误对象的识别与展示。后端返回的 AppError 走 code 查文案，未知错误只展示 message。
// Ref: TASK-0004 / DD-0001 6.1「错误码表」、ARCH-0001 8.3

import type { AppError } from '../types/generated/AppError';
import type { ErrorCategory } from '../types/generated/ErrorCategory';

const CATEGORIES: ReadonlySet<string> = new Set<ErrorCategory>([
  'cfg',
  'cred',
  'net',
  'auth',
  'host',
  'tun',
  'file',
  'ipc',
  'plat',
  'intl',
]);

/** 类型守卫：判断 IPC 抛出的值是否是契约里的错误对象。 */
export function isAppError(value: unknown): value is AppError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.code === 'string' &&
    typeof record.category === 'string' &&
    CATEGORIES.has(record.category) &&
    typeof record.message === 'string' &&
    typeof record.retryable === 'boolean'
  );
}

/**
 * 把任意错误转成一行可展示文本。
 * 文案键缺失时退回后端 `message`，避免界面上出现键名。
 */
export function describeError(error: unknown, translate: (key: string) => string): string {
  if (isAppError(error)) {
    const key = `error.${error.code}.message`;
    const text = translate(key);
    return `${error.code} ${text === key ? error.message : text}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
