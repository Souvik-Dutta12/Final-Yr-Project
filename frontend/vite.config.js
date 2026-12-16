import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  // Addresses are read from frontend/.env (defaults are used if not set)
  const env = loadEnv(mode, process.cwd(), '')
  const TS_SERVER = env.VITE_API_TARGET || 'http://localhost:8010' // TypeScript server
  const PY_SERVER = env.VITE_PY_TARGET || 'http://localhost:8000'  // Python server

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        // TS mode (VITE_API_MODE=ts)
        '/api': TS_SERVER,
        // Python mode (default) + land cover (always Python, in both modes)
        '/soil': PY_SERVER,
        '/crops-reccomendation': PY_SERVER,
        '/analyze': PY_SERVER,
        '/analyse': PY_SERVER,
        '/change': PY_SERVER,
        '/farmland': PY_SERVER,
        '/land-cover': PY_SERVER,
      },
    },
  }
})