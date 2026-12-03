import path from 'path';
import { createHash } from 'crypto';
import fs from 'fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Vercel cachea los assets con hash como `immutable` durante un año. La CSP
// viaja también en la respuesta del worker de Phonon, así que si cambia la CSP
// y el nombre del worker no cambia, los navegadores que ya lo cachearon siguen
// aplicando la CSP antigua y bloquean WebAssembly. Incluir un hash de la CSP en
// el nombre del worker (y de sus assets) fuerza una URL nueva cuando la CSP
// cambia, sin obligar a los usuarios a limpiar la caché.
const vercelConfig = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'vercel.json'), 'utf8'),
);
const contentSecurityPolicy =
  vercelConfig.headers
    ?.find((rule: any) => rule.source === '/(.*)')
    ?.headers?.find((header: any) => header.key === 'Content-Security-Policy')
    ?.value ?? '';
const cspVersion = createHash('sha256').update(contentSecurityPolicy).digest('hex').slice(0, 8);

export default defineConfig(({ mode }) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      }
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
          secure: false,
        }
      }
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.includes('node_modules')) {
              // Messaging y App Check solo se importan dinámicamente cuando el
              // usuario activa esas funciones. Mantenerlos fuera del chunk base
              // de Firebase evita descargarlos durante el arranque de la app.
              if (normalizedId.includes('firebase/messaging') || normalizedId.includes('@firebase/messaging')) {
                return 'firebase-messaging';
              }
              if (normalizedId.includes('firebase/app-check') || normalizedId.includes('@firebase/app-check')) {
                return 'firebase-app-check';
              }
              if (normalizedId.includes('firebase')) {
                return 'vendor-firebase';
              }
              if (normalizedId.includes('framer-motion') || normalizedId.includes('gsap')) {
                return 'vendor-motion';
              }
              if (normalizedId.includes('recharts')) {
                return 'vendor-charts';
              }
            }
          }
        }
      }
    },
    worker: {
      rollupOptions: {
        output: {
          entryFileNames: `assets/[name]-[hash]-csp${cspVersion}.js`,
          chunkFileNames: `assets/[name]-[hash]-csp${cspVersion}.js`,
          assetFileNames: `assets/[name]-[hash]-csp${cspVersion}[extname]`,
        },
      },
    },
  };
});
