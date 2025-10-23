import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'


// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // String shorthand for simple proxy
      '/api': {
        target: 'http://localhost:8000', // Your backend server address
        changeOrigin: true,
        secure: false,      
      },
    }
  }
})
