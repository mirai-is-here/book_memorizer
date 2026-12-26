import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/book_memorizer/',
  plugins: [react()],
})
