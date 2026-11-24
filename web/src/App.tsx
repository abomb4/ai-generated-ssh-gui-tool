// 组合外壳：只做数据装载与组合，不写业务。
// Ref: TASK-0004 / DD-0001 4.3.1

import { useEffect, useState, type JSX } from 'react';

import { appInfo } from './ipc/gateway';
import { Shell } from './shell/Shell';
import type { AppInfo } from './types/generated/AppInfo';

export function App(): JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    appInfo()
      .then((value) => {
        if (!cancelled) {
          setInfo(value);
        }
      })
      .catch((error: unknown) => {
        console.error('读取 app_info 失败', error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <Shell info={info} />;
}
