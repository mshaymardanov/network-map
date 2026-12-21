import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/network-map/', // GitHub Pages project path
  plugins: [
    preact(),
    {
      // The page can only connect to this site and to Claude. A meta tag does not cover the PDF worker or the service worker.
      name: 'content-security-policy',
      apply: 'build',
      transformIndexHtml: () => [{
        tag: 'meta', injectTo: 'head-prepend',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'self'; connect-src 'self' https://api.anthropic.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'" },
      }],
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Network Map',
        short_name: 'Network',
        description: 'Your people, what they know, and who can help.',
        start_url: '/network-map/',
        scope: '/network-map/',
        display: 'standalone',
        background_color: '#eef2fb',
        theme_color: '#eef2fb',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,mjs,css,html,png,svg,woff2}'], globIgnores: ['design-options.html'] },
    }),
  ],
})
