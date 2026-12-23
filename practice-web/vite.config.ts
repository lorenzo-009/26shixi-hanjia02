import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

const DEFAULT_BACKEND = 'http://127.0.0.1:8083'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // target 只参与 Node 侧代理转发；后端地址变更时改 .env.development 即可。
  const proxyTarget = env.VITE_API_PROXY_TARGET || DEFAULT_BACKEND

  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        // 保留 /api 前缀并原样转发到后端，例如：
        // http://127.0.0.1:5173/api/auth/login -> http://127.0.0.1:8083/api/auth/login
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
  }
})
