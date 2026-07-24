/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/gestiondocumentos',
  reactStrictMode: true,
  swcMinify: true,
  output: 'standalone',
  images: {
    domains: ['localhost', 'aplicaciones.azaleia.com.pe'],
    unoptimized: process.env.NODE_ENV === 'development',
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  async rewrites() {
    return [
      {
        source: '/uploads/:path*',
        destination: '/api/uploads/:path*',
      },
    ]
  },
  // Security headers
  async headers() {
    // Content Security Policy - Política de seguridad de contenido
    const cspDirectives = [
      "default-src 'self'",
      // Scripts: self + inline necesario para Next.js + eval para dev
      process.env.NODE_ENV === 'development'
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
        : "script-src 'self' 'unsafe-inline'", // Producción más estricto
      // Estilos: self + inline para Tailwind/estilos dinámicos
      "style-src 'self' 'unsafe-inline'",
      // Imágenes: self + data (base64) + blob + dominios permitidos
      "img-src 'self' data: blob: https://aplicaciones.azaleia.com.pe https://*.googleapis.com",
      // Fonts: self + data + Google Fonts
      "font-src 'self' data: https://fonts.gstatic.com",
      // Conexiones: self + APIs necesarias
      "connect-src 'self' https://generativelanguage.googleapis.com https://vision.googleapis.com https://sheets.googleapis.com https://www.googleapis.com https://apis.sunat.gob.pe",
      // Frames: ninguno (ya tenemos X-Frame-Options)
      "frame-ancestors 'none'",
      // Forms: solo al mismo origen
      "form-action 'self'",
      // Base URI
      "base-uri 'self'",
      // Object/embed: ninguno
      "object-src 'none'",
    ].join('; ')

    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: cspDirectives,
          },
        ],
      },
    ]
  },
}

module.exports = nextConfig
