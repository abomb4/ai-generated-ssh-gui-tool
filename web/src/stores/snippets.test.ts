// Ref: TASK-0024 / FR-025（分组与组内顺序的唯一来源是命令列表；写路径失败回滚）
import { beforeEach, describe, expect, it, vi } from 'vitest';

const gateway = vi.hoisted(() => ({
  snippetList: vi.fn(),
  snippetSave: vi.fn(),
  snippetDelete: vi.fn(),
  snippetReorder: vi.fn(),
}));

vi.mock('../ipc/gateway', () => gateway);

import type { QuickCommand } from '../types/generated/QuickCommand';
import { commandsInGroup, groupNames, groupOf, NO_GROUP_LABEL, useSnippetsStore } from './snippets';
import { useToastStore } from './toasts';

function command(id: string, group: string | null): QuickCommand {
  return { id, name: id, content: id, group, order: 0, danger: false };
}

const COMMANDS: readonly QuickCommand[] = [
  command('a', null),
  command('b', '运维'),
  command('c', '运维'),
  command('d', '巡检'),
];

function reset(): void {
  gateway.snippetList.mockReset();
  gateway.snippetSave.mockReset();
  gateway.snippetDelete.mockReset();
  gateway.snippetReorder.mockReset();
  useSnippetsStore.setState({ commands: [], loading: false, error: null });
  useToastStore.setState({ toasts: [], notices: [] });
}

beforeEach(reset);

describe('快捷命令分组', () => {
  it('shouldTreatMissingGroupAsEmptyName', () => {
    expect(groupOf(command('x', null))).toBe(NO_GROUP_LABEL);
    expect(groupOf(command('x', '运维'))).toBe('运维');
  });

  it('shouldListGroupsInFirstSeenOrder', () => {
    expect(groupNames(COMMANDS)).toEqual(['', '运维', '巡检']);
  });

  it('shouldPickCommandsOfOneGroupOnly', () => {
    const ops = commandsInGroup(COMMANDS, '运维');
    expect(ops.map((item) => item.id)).toEqual(['b', 'c']);
    expect(commandsInGroup(COMMANDS, '').map((item) => item.id)).toEqual(['a']);
  });
});

describe('快捷命令写路径', () => {
  it('shouldReloadAfterSave', async () => {
    gateway.snippetSave.mockResolvedValue('id-new');
    gateway.snippetList.mockResolvedValue([command('id-new', null)]);

    const id = await useSnippetsStore.getState().save(command('', null), true);

    expect(id).toBe('id-new');
    expect(useSnippetsStore.getState().commands).toHaveLength(1);
    expect(gateway.snippetList).toHaveBeenCalledTimes(1);
  });

  it('shouldPushToastWhenSaveFails', async () => {
    gateway.snippetSave.mockRejectedValue(new Error('磁盘已满'));

    const id = await useSnippetsStore.getState().save(command('', null), true);

    expect(id).toBeNull();
    expect(useSnippetsStore.getState().error).not.toBeNull();
    expect(useToastStore.getState().notices).toHaveLength(1);
  });

  it('shouldKeepListWhenReorderFails', async () => {
    useSnippetsStore.setState({ commands: [command('a', null), command('b', null)] });
    gateway.snippetReorder.mockRejectedValue(new Error('排序失败'));

    const done = await useSnippetsStore.getState().reorder('a', null, 1);

    expect(done).toBe(false);
    const ids = useSnippetsStore.getState().commands.map((item) => item.id);
    expect(ids).toEqual(['a', 'b']);
  });

  it('shouldClearSelectionSourceAfterDelete', async () => {
    useSnippetsStore.setState({ commands: [command('a', null)] });
    gateway.snippetDelete.mockResolvedValue(null);
    gateway.snippetList.mockResolvedValue([]);

    const done = await useSnippetsStore.getState().remove('a');

    expect(done).toBe(true);
    expect(useSnippetsStore.getState().commands).toHaveLength(0);
  });
});
