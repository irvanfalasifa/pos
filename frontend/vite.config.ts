import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Membuka server pengembangan ke jaringan Wi-Fi agar bisa dibuka dari ponsel
    host: true,
    // Halaman menu publik memanggil /api lewat alamat yang sama dengan halamannya
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true, xfwd: true },
    },
  },
})