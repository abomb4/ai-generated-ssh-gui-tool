// 运行期标识生成：模块级可变序号封装在闭包内，不对外暴露。
// Ref: TASK-0024 / RV-0011 R-009

/** 带前缀的递增标识生成器。 */
export interface IdGenerator {
  /**
   * 取下一个标识。
   *
   * @returns 形如 `prefix-1` 的标识，序号从 1 起
   */
  readonly next: () => string;
}

/**
 * 创建一个带前缀的递增标识生成器。
 *
 * 序号只用于界面内的唯一标识，不参与持久化，也不保证跨进程一致。
 *
 * @param prefix 标识前缀，例如 `toast`
 * @returns 生成器实例
 */
export function createIdGenerator(prefix: string): IdGenerator {
  let sequence = 0;
  const next = (): string => {
    sequence += 1;
    return prefix + '-' + String(sequence);
  };
  return { next };
}
