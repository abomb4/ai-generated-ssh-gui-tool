// 文案表访问入口。组件只取键，不写中文字面量（DD-0001 6.4）。
import zhCN from './zh-CN.json';

const MESSAGES: Readonly<Record<string, string>> = zhCN;

/** 取文案；缺键时返回键本身并记一条 warn，便于发现漏登记。 */
export function t(key: string): string {
  const text = MESSAGES[key];
  if (text === undefined) {
    console.warn(`[locale] 缺少文案键：${key}`);
    return key;
  }
  return text;
}

/** 文案键是否存在；注册表校验用它代替取文案，避免缺键只记 warn。 */
export function hasMessage(key: string): boolean {
  return MESSAGES[key] !== undefined;
}

/** 供单测与排查使用的键总数。 */
export function messageCount(): number {
  return Object.keys(MESSAGES).length;
}
