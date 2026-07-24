import './globals.css'
import 'sileo/styles.css'
import type { Metadata, Viewport } from 'next'
import { Poppins } from 'next/font/google'
import Script from 'next/script'
import Providers from '@/components/Providers'
import { SileoToaster } from '@/components/SileoToaster'

const poppins = Poppins({
  weight: ['300', '400', '500', '600', '700'],
  subsets: ['latin'],
  display: 'swap',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0ea5e9',
}

export const metadata: Metadata = {
  title: 'Sistema de Gestión de Documentos',
  description: 'Sistema inteligente de gestión y procesamiento de documentos',
  manifest: '/gestiondocumentos/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Invoice OCR',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className={poppins.className}>
        <Providers>
          {children}
          <SileoToaster />
        </Providers>
        <Script src="/chat/portal-chat.js" strategy="afterInteractive" />
      </body>
    </html>
  )
}
