// 剪贴板读写：走 Tauri 原生插件，避免 WebView2 弹站点权限提示。
// Ref: TASK-0006 / FR-046、DD-0001 4.3.3「输入」

import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';

/** 写入纯文本。 */
export async function copyText(text: string): Promise<void> {
  await writeText(text);
}

/** 读取纯文本；剪贴板为空时返回空串。 */
export async function pasteText(): Promise<string> {
  const text = await readText();
  return text ?? '';
}
