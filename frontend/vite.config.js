import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const TS_SERVER = env.VITE_API_TARGET || 'http://localhost:8010/api/v1'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: TS_SERVER.replace(/\/api\/v1\/?$/, ''),
          changeOrigin: true,
        },
      },
    },
  }
})