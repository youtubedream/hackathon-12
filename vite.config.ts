import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'LAB_')
  const server = {
    // Use the upstream Host but keep the browser's Origin for Hono's checks.
    proxy: { '/api': { target: env.LAB_API_TARGET || 'http://127.0.0.1:3000', changeOrigin: true } },
    allowedHosts: env.LAB_PUBLIC_ORIGIN ? [new URL(env.LAB_PUBLIC_ORIGIN).hostname] : [],
  }
  return { plugins: [react(), tailwindcss()], server, preview: server }
})
