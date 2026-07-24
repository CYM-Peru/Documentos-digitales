'use client'

import { useEffect, useState } from 'react'
import { Monitor, Smartphone, Sun, Moon, Lock } from 'lucide-react'
import { Showcase } from './showcases'

const LAB_KEY = process.env.NEXT_PUBLIC_STYLE_LAB_KEY || 'azaleia2026'
const BASE = '/gestiondocumentos/style-lab'

type ThemeV = '' | 'azaleia' | 'slate' | 'emerald'
type Mode = 'light' | 'dark'
type Device = 'desktop' | 'mobile'

const THEMES: { v: ThemeV; label: string; sub: string }[] = [
  { v: '', label: 'Actual', sub: 'referencia' },
  { v: 'azaleia', label: 'Propuesta A', sub: 'Azaleia' },
  { v: 'slate', label: 'Propuesta B', sub: 'Premium' },
  { v: 'emerald', label: 'Propuesta C', sub: 'Fresca' },
]

/* Subárbol que cambia de piel según data-theme / data-mode. */
function ShowcaseRoot({ theme, mode, mobile }: { theme: ThemeV; mode: Mode; mobile: boolean }) {
  return (
    <div
      data-theme={theme || undefined}
      data-mode={mode === 'dark' ? 'dark' : undefined}
      className="min-h-full bg-bg text-ink"
    >
      <Showcase mobile={mobile} />
    </div>
  )
}

function AccessScreen() {
  const url = `${BASE}?key=${LAB_KEY}`
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center mx-auto mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Probador de estilos</h1>
        <p className="text-sm text-slate-500 mt-2">
          Esta página requiere una clave de acceso. Abre el enlace con la clave:
        </p>
        <a
          href={url}
          className="block mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors break-all"
        >
          {url}
        </a>
      </div>
    </div>
  )
}

export default function StyleLabPage() {
  const [mounted, setMounted] = useState(false)
  const [embed, setEmbed] = useState(false)
  const [embedMobile, setEmbedMobile] = useState(false)
  const [authorized, setAuthorized] = useState(false)
  const [theme, setTheme] = useState<ThemeV>('')
  const [mode, setMode] = useState<Mode>('light')
  const [device, setDevice] = useState<Device>('desktop')

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    setAuthorized(sp.get('key') === LAB_KEY)
    setEmbed(sp.get('embed') === '1')
    setEmbedMobile(sp.get('m') === '1')
    const t = (sp.get('theme') || '') as ThemeV
    if (['', 'azaleia', 'slate', 'emerald'].includes(t)) setTheme(t)
    setMode(sp.get('mode') === 'dark' ? 'dark' : 'light')
    setMounted(true)
  }, [])

  if (!mounted) return null
  if (!authorized) return <AccessScreen />

  // Modo embebido / enlace directo (usado para capturas y deep-links)
  if (embed) {
    return (
      <div
        data-theme={theme || undefined}
        data-mode={mode === 'dark' ? 'dark' : undefined}
        className="min-h-screen bg-bg text-ink"
      >
        <div className={embedMobile ? 'mx-auto' : ''} style={embedMobile ? { maxWidth: 412 } : undefined}>
          <Showcase mobile={embedMobile} />
        </div>
      </div>
    )
  }

  const mobile = device === 'mobile'

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Barra de control (chrome neutro, estable sin importar la dirección) */}
      <header className="sticky top-0 z-50 bg-slate-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6">
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-sm font-bold">
              GD
            </span>
            <div>
              <p className="text-sm font-semibold leading-tight">Probador de estilos</p>
              <p className="text-[11px] text-slate-400 leading-tight">Gestión Documentos</p>
            </div>
          </div>

          {/* Direcciones */}
          <div className="flex items-center gap-1.5 flex-wrap flex-1">
            {THEMES.map((t) => (
              <button
                key={t.v || 'base'}
                onClick={() => setTheme(t.v)}
                className={
                  'px-3 py-1.5 rounded-lg text-left transition-all ' +
                  (theme === t.v ? 'bg-white text-slate-900 shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700')
                }
              >
                <span className="block text-xs font-semibold leading-tight">{t.label}</span>
                <span className="block text-[10px] opacity-70 leading-tight">{t.sub}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {/* Modo claro / oscuro */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
              <button
                onClick={() => setMode('light')}
                className={
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ' +
                  (mode === 'light' ? 'bg-white text-slate-900' : 'text-slate-300')
                }
              >
                <Sun className="w-3.5 h-3.5" /> Claro
              </button>
              <button
                onClick={() => setMode('dark')}
                className={
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ' +
                  (mode === 'dark' ? 'bg-white text-slate-900' : 'text-slate-300')
                }
              >
                <Moon className="w-3.5 h-3.5" /> Oscuro
              </button>
            </div>

            {/* Dispositivo */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
              <button
                onClick={() => setDevice('desktop')}
                className={
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ' +
                  (device === 'desktop' ? 'bg-white text-slate-900' : 'text-slate-300')
                }
              >
                <Monitor className="w-3.5 h-3.5" /> Compu
              </button>
              <button
                onClick={() => setDevice('mobile')}
                className={
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ' +
                  (device === 'mobile' ? 'bg-white text-slate-900' : 'text-slate-300')
                }
              >
                <Smartphone className="w-3.5 h-3.5" /> Celular
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Lienzo de vista previa */}
      <div className="flex-1 flex items-start justify-center p-4 sm:p-8 overflow-auto">
        {!mobile ? (
          <div
            className="w-full max-w-[1200px] rounded-xl border border-slate-300 bg-white overflow-hidden shadow-2xl flex flex-col"
            style={{ height: '78vh' }}
          >
            <div className="h-8 bg-slate-200 flex items-center gap-1.5 px-3 border-b border-slate-300 flex-shrink-0">
              <span className="w-3 h-3 rounded-full bg-red-400" />
              <span className="w-3 h-3 rounded-full bg-amber-400" />
              <span className="w-3 h-3 rounded-full bg-emerald-400" />
              <span className="ml-3 text-[11px] text-slate-500">aplicaciones.azaleia.com.pe/gestiondocumentos</span>
            </div>
            <div className="flex-1 overflow-y-auto">
              <ShowcaseRoot theme={theme} mode={mode} mobile={false} />
            </div>
          </div>
        ) : (
          <div
            className="rounded-[2.75rem] border-[11px] border-slate-900 bg-slate-900 overflow-hidden shadow-2xl"
            style={{ width: '412px' }}
          >
            <div className="overflow-y-auto bg-white" style={{ height: '780px' }}>
              <ShowcaseRoot theme={theme} mode={mode} mobile={true} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
