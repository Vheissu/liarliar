import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // It’s served from this machine, so splitting it up gains nothing.
  build: { chunkSizeWarningLimit: 1000 },
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8765' },
    fs: { deny: ['.env', '.env.*', '**/.git/**', '**/.data/**', '**/.cache/**', '**/.venv/**'] },
  },
})
