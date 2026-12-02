// 发送记录切片用例：可疑标注透传、200 条上限与清空。
// Ref: TASK-0027 / FR-024、TP-057、TP-060（发送记录聚合与可疑标注）

import { beforeEach, describe, expect, it } from 'vitest';

import { useSendLogStore } from './sendlog';
import type { SendRecordInput } from './sendlog';

/** 生成第 index 条发送记录；第 0 条带可疑标注。 */
function input(index: number): SendRecordInput {
  return {
    scope: 'current',
    command: `cmd-${index}`,
    delivered: 1,
    failures: [],
    suspects: index === 0 ? ['01 host'] : [],
  };
}

beforeEach(() => {
  useSendLogStore.setState({ records: [] });
});

describe('useSendLogStore', () => {
  it('shouldKeepSuspectsOnAppend', () => {
    useSendLogStore.getState().append(input(0));

    const [record] = useSendLogStore.getState().records;
    expect(record?.suspects).toEqual(['01 host']);
    expect(record?.delivered).toBe(1);
  });

  it('shouldDropOldestWhenLimitReached', () => {
    for (let index = 0; index < 201; index += 1) {
      useSendLogStore.getState().append(input(index));
    }

    const records = useSendLogStore.getState().records;
    expect(records).toHaveLength(200);
    expect(records[0]?.command).toBe('cmd-200');
    expect(records[199]?.command).toBe('cmd-1');
  });

  it('shouldResetRecordsOnClear', () => {
    useSendLogStore.getState().append(input(0));
    useSendLogStore.getState().clear();

    expect(useSendLogStore.getState().records).toHaveLength(0);
  });
});
