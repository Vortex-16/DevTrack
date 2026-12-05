import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, './src'),
        },
    },
    build: {
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (!id.includes('node_modules')) return;
                    if (/[\\/](react|react-dom|react-router-dom|react-router)[\\/]/.test(id)) {
                        return 'vendor-react';
                    }
                    if (id.includes('@clerk')) return 'vendor-clerk';
                    if (id.includes('firebase')) return 'vendor-firebase';
                    if (id.includes('framer-motion') || id.includes('gsap') || id.includes('lenis')) return 'vendor-motion';
                    if (id.includes('lucide-react') || id.includes('react-icons')) return 'vendor-icons';
                    if (id.includes('docx') || id.includes('file-saver')) return 'vendor-docs';
                    if (id.includes('react-markdown') || id.includes('@lottiefiles') || id.includes('@paper-design')) {
                        return 'vendor-media';
                    }
                },
            },
        },
        chunkSizeWarningLimit: 600,
    },
    server: {
        proxy: {
            '/api': {
                target: 'http://localhost:9000',
                changeOrigin: true,
                secure: false,
            }
        }
    }
})

