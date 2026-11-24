import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Ref: TASK-0004 / DD-0001 2.4「构建与打包」——devUrl 固定 1420，首屏产物按需分割
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
        },
      },
    },
  },
});
