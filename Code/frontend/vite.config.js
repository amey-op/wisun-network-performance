import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev server: proxy /api to the backend (default local; set VITE_PROXY_TARGET=http://<pi-ip>:8000 to use the Pi)
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000' } },
})
