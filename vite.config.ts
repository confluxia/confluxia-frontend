import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => {
  // The dev server forwards the backend API and the RPC node, which refuse cross-site browser requests.
  // CONFLUXIA_API_URL has no VITE_ prefix, so it stays out of the app bundle.
  const backend = loadEnv(mode, process.cwd(), '').CONFLUXIA_API_URL?.trim().replace(/\/+$/, '') || 'http://127.0.0.1'
  const forward = { target: backend, changeOrigin: true }
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [
        { find: /^buffer$/, replacement: fileURLToPath(import.meta.resolve('buffer/index.js')) },
        { find: /^events$/, replacement: fileURLToPath(import.meta.resolve('events/events.js')) },
      ],
    },
    server: {
      proxy: { '/api': forward, '/rpc': forward },
      host: '127.0.0.1',
      watch: { ignored: ['**/.yarn/**'] },
    },
  }
})
