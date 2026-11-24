import { defineConfig } from 'vitest/config';

// 界面层单测只跑纯逻辑，不依赖 DOM 与真实 IPC
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
