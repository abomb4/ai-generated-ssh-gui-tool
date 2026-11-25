// 主机密钥与质询的临时承接：先发事件，这里用系统确认框应答。
// Ref: TASK-0006 / FR-010、FR-055、DD-0001 4.3.6「主机密钥确认」
//
// 占位实现：S3-05 只保证链路可用，正式对话框（指纹分组展示、记住选项、移除旧记录）
// 归 4.3.6 的编辑器与对话框任务；在它落地前不要把它当作最终交互。

import { onAuthPrompt, onHostKeyPrompt, sessionAuthReply, sessionHostkeyReply } from '../../ipc/gateway';
import { t } from '../../locales';

/** 订阅两类提示事件；返回取消订阅函数。 */
export async function initSessionPrompts(): Promise<() => void> {
  const stopHostKey = await onHostKeyPrompt(async (event) => {
    const message = [
      `${event.host}:${event.port}`,
      `${t('session.hostkey.algorithm')} ${event.algorithm}`,
      `${t('session.hostkey.fingerprint')} ${event.fingerprint}`,
      '',
      event.changed ? t('session.hostkey.changed') : t('session.hostkey.unknown'),
    ].join('\n');
    const accept = window.confirm(message);
    // 接受即记住：FR-010 要求确认后写入 known_hosts，下次不再重复询问。
    await sessionHostkeyReply(event.session_id, event.challenge_id, accept, accept).catch(
      (error: unknown) => {
        console.warn('[session] 主机密钥应答失败', error);
      },
    );
  });

  const stopAuth = await onAuthPrompt(async (event) => {
    const answers: string[] = [];
    for (const item of event.prompts) {
      const answer = window.prompt(item.text, '');
      if (answer === null) {
        return;
      }
      answers.push(answer);
    }
    await sessionAuthReply(event.session_id, event.challenge_id, answers).catch(
      (error: unknown) => {
        console.warn('[session] 质询应答失败', error);
      },
    );
  });

  return () => {
    stopHostKey();
    stopAuth();
  };
}
