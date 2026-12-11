import { networkInterfaces } from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import obfuscatorPlugin from 'vite-plugin-javascript-obfuscator'

const IPS_LAN_EVAP = ['192.168.0.10', '192.168.10.10']

function hostDesarrollo() {
  const ipsDelEquipo = new Set(
    Object.values(networkInterfaces())
      .flatMap(interfaces => interfaces ?? [])
      .filter(interfaz => interfaz.family === 'IPv4' && !interfaz.internal)
      .map(interfaz => interfaz.address)
  )

  return IPS_LAN_EVAP.find(ip => ipsDelEquipo.has(ip)) ?? '127.0.0.1'
}

export default defineConfig(({ command, isPreview }) => ({
  server: {
    host: command === 'serve' && !isPreview ? hostDesarrollo() : '127.0.0.1',
    port: 5173,
    strictPort: true,
    allowedHosts: [
      'evap.maq.goldanda.cl',
      'evap.ros.goldanda.cl'
    ]
  },
  plugins: [
    tailwindcss(), // Plugin nativo de Tailwind v4
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { maximumFileSizeToCacheInBytes: 3 * 1024 * 1024 },
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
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
    // NUEVO: Plugin de ofuscación
    obfuscatorPlugin({
      include: ['src/**/*.js', 'src/**/*.jsx'],
      exclude: [/node_modules/],
      apply: 'build', // Muy importante: Solo se aplica al hacer build (producción)
      options: {
        compact: true,
        controlFlowFlattening: true, // Rompe la estructura lógica de los if/else/for
        controlFlowFlatteningThreshold: 0.75, // Aplica al 75% del código (equilibrio seguridad/rendimiento)
        numbersToExpressions: true, // Cambia números por operaciones matemáticas confusas
        simplify: true,
        stringArrayShuffle: true, // Mezcla los textos
        splitStrings: true, // Divide cadenas largas
        stringArrayThreshold: 0.75
      }
    })
  ]
}))