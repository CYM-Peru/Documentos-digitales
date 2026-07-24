import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Probador de estilos · Gestión Documentos',
  robots: { index: false, follow: false },
}

export default function StyleLabLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
