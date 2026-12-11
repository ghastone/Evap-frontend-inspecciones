
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(async ({ command }) => {

  // Cargar la ofuscación únicamente en producción.
  const obfuscatorPlugin = command === 'build'
    ? (await import('vite-plugin-javascript-obfuscator')).default
    : null;

  return ({

    // ==========================================
    // SERVIDOR DE DESARROLLO Y SEGURIDAD
    // ==========================================
    server: {

      // Permitir acceso local y mediante red LAN.
      host: '0.0.0.0',

      port: 5173,
      strictPort: true,

      // Dominios autorizados por TI.
      allowedHosts: [
        'evap.maq.goldanda.cl',
        'evap.ros.goldanda.cl'
      ],

      // Restringir solicitudes de otros orígenes a Vite.
      cors: false,

      // Protección de archivos sensibles.
      fs: {
        strict: true,

        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key,p12,pfx,cer,der}',
          '.npmrc',
          '.yarnrc.yml',
          '**/.git/**',

          // Protección adicional de archivos EVAP.
          '**/backend/**',
          '**/*.sql',
          '**/*.{bak,backup,dump,zip,tar,tgz,gz,7z,rar}'
        ]
      }
    },

    // ==========================================
    // SERVIDOR DE VISTA PREVIA
    // ==========================================
    preview: {
      host: '127.0.0.1',
      allowedHosts: [],
      cors: false,
      strictPort: true
    },

    // ==========================================
    // COMPILACIÓN DE PRODUCCIÓN
    // ==========================================
    build: {

      // No generar mapas de código fuente.
      sourcemap: false
    },

    // ==========================================
    // PLUGINS
    // ==========================================
    plugins: [

      tailwindcss(),

      react(),

      // ========================================
      // CONFIGURACIÓN PWA
      // ========================================
      VitePWA({

        registerType: 'autoUpdate',

        workbox: {
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
        },

        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png'
        ],

        manifest: {

          name: 'QC Evap Plus - Ingreso',

          short_name: 'QC Evap+',

          description: 'Sistema de control de calidad para planta',

          theme_color: '#1E293B',

          background_color: '#F8FAFC',

          display: 'standalone',

          orientation: 'landscape',

          icons: [
            {
              src: '/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: '/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            },
            {
              src: '/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable'
            }
          ]
        }
      }),

      // ========================================
      // OFUSCACIÓN DEL CÓDIGO EN PRODUCCIÓN
      // ========================================
      ...(command === 'build' ? [

        obfuscatorPlugin({

          include: [
            'src/**/*.js',
            'src/**/*.jsx'
          ],

          exclude: [/node_modules/],

          apply: 'build',

          options: {

            compact: true,

            controlFlowFlattening: true,

            controlFlowFlatteningThreshold: 0.75,

            numbersToExpressions: true,

            simplify: true,

            stringArrayShuffle: true,

            splitStrings: true,

            stringArrayThreshold: 0.75

          }
        })

      ] : [])

    ]
  })
})
