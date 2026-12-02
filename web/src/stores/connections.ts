// 连接库切片：分组与连接视图的唯一来源。
// Ref: TASK-0005 / DD-0001 4.3.1「状态切片」、API-007、API-038、API-073
// Ref: TASK-0024 / RV-0011 R-011（`loaded` 标志与 `ensureLoaded` 去重）
//
// 界面只读这里的数据；增删改一律走命令，命令成功后再整体刷新，避免本地状态与磁盘分叉。

import { create } from 'zustand';

import { describeError } from '../ipc/errors';
import { cfgRead, connList } from '../ipc/gateway';
import { t } from '../locales';
import type { ConnectionView } from '../types/generated/ConnectionView';
import type { Group } from '../types/generated/Group';

const SEARCH_DEBOUNCE_MS = 120;

interface ConnectionsState {
  /** 分组，来自 `cfg_read` */
  readonly groups: Group[];
  /** 当前查询命中的连接；无查询时与 `all` 相同 */
  readonly rows: ConnectionView[];
  /** 全量连接，用于分组计数 */
  readonly all: ConnectionView[];
  /** 当前查询串 */
  readonly query: string;
  /** 首次加载中 */
  readonly loading: boolean;
  /** 是否已成功加载过一次；多个视图靠它避免重复首屏请求 */
  readonly loaded: boolean;
  /** 最近的错误文本；无错误为 null */
  readonly error: string | null;
  /** 拉取分组与全量连接 */
  readonly load: () => Promise<void>;
  /** 未加载且未在加载时拉取一次；已加载或正在加载时直接返回 */
  readonly ensureLoaded: () => Promise<void>;
  /** 改查询串并触发后端搜索 */
  readonly search: (query: string) => void;
  /** 数据变更后的静默刷新，保留当前查询 */
  readonly refresh: () => Promise<void>;
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSequence = 0;

function errorText(error: unknown): string {
  return describeError(error, t);
}

export const useConnectionsStore = create<ConnectionsState>((set, get) => ({
  groups: [],
  rows: [],
  all: [],
  query: '',
  loading: false,
  loaded: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const snapshot = await cfgRead();
      const all = await connList(null, '');
      const query = get().query.trim();
      const rows = query === '' ? all : await connList(null, query);
      set({ groups: snapshot.groups, all, rows, loading: false, loaded: true });
    } catch (error: unknown) {
      set({ loading: false, error: errorText(error) });
    }
  },

  ensureLoaded: async () => {
    const state = get();
    if (state.loaded || state.loading) {
      return;
    }
    await get().load();
  },

  refresh: async () => {
    await get().load();
  },

  search: (query: string) => {
    set({ query });
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
    }
    searchTimer = setTimeout(() => {
      searchTimer = null;
      const trimmed = query.trim();
      const sequence = ++searchSequence;
      void connList(null, trimmed)
        .then((rows) => {
          if (sequence === searchSequence) {
            set({ rows, error: null });
          }
        })
        .catch((error: unknown) => {
          if (sequence === searchSequence) {
            set({ error: errorText(error) });
          }
        });
    }, SEARCH_DEBOUNCE_MS);
  },
}));
