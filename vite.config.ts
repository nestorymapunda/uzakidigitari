import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) {
              return 'vendor-react'
            }
            if (id.includes('@supabase')) {
              return 'vendor-supabase'
            }
            if (id.includes('lucide-react') || id.includes('react-hot-toast') || id.includes('react-hook-form')) {
              return 'vendor-ui'
            }
            if (id.includes('@tanstack') || id.includes('date-fns') || id.includes('zustand')) {
              return 'vendor-data'
            }
            if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('qrcode')) {
              return 'vendor-pdf'
            }
          }
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
})
