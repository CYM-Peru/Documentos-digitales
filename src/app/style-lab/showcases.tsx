'use client'

import { useState } from 'react'
import {
  FileText,
  Receipt,
  Wallet,
  Search,
  Bell,
  Menu,
  Plus,
  Filter,
  ShieldCheck,
  LogOut,
  Camera,
  X,
} from 'lucide-react'
import { Button, Select, DatePicker, FileButton, Modal, cx } from '@/components/ui'
import {
  docs,
  cajaChica,
  userOptions,
  cajaOptions,
  tipoDocOptions,
  STATUS_LABEL,
  STATUS_CLASS,
  money,
  fechaCorta,
  type DemoDoc,
} from './fixtures'

/* ------------------------------------------------------------------ helpers */

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{title}</h2>
        {desc && <p className="text-xs text-ink-muted/80 mt-0.5">{desc}</p>}
      </div>
      {children}
    </section>
  )
}

function StatusBadge({ status }: { status: DemoDoc['status'] }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
        STATUS_CLASS[status]
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
      {STATUS_LABEL[status]}
    </span>
  )
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        'w-full px-3 py-2 text-sm rounded-token border border-line bg-surface text-ink',
        'placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-token/30 focus:border-brand transition-all',
        props.className
      )}
    />
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-xs font-medium text-ink-secondary mb-1">{children}</label>
}

function DocThumb() {
  return (
    <div className="w-full h-full flex items-center justify-center bg-surface-2 text-ink-muted">
      <Receipt className="w-7 h-7 opacity-50" />
    </div>
  )
}

/* ------------------------------------------------------------------ header */

function HeaderShowcase({ mobile }: { mobile: boolean }) {
  return (
    <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-lg border-b border-line shadow-card">
      <div
        className={cx(
          'mx-auto w-full px-4 py-3 flex items-center justify-between gap-3',
          mobile ? 'max-w-full' : 'max-w-6xl'
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          {mobile && (
            <button className="tap-target flex items-center justify-center rounded-token text-ink-secondary hover:bg-surface-2">
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="w-10 h-10 rounded-token bg-brand-gradient flex items-center justify-center text-white shadow-card flex-shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-ink leading-tight truncate">Gestión Documentos</p>
            <p className="text-xs text-ink-muted truncate">Azaleia Perú · Caja Chica</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!mobile && (
            <>
              <Button variant="ghost" size="sm" leftIcon={<ShieldCheck className="w-4 h-4" />}>
                Aprobación
              </Button>
              <Button variant="ghost" size="sm">
                Mis Planillas
              </Button>
            </>
          )}
          <button className="relative tap-target flex items-center justify-center rounded-token text-ink-secondary hover:bg-surface-2">
            <Bell className="w-5 h-5" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-danger" />
          </button>
          <div className="flex items-center gap-2 pl-1">
            <div className="w-9 h-9 rounded-full bg-brand-gradient flex items-center justify-center text-white text-sm font-semibold">
              CP
            </div>
            {!mobile && <span className="text-sm font-medium text-ink-secondary">Christian</span>}
          </div>
          {!mobile && (
            <button className="tap-target flex items-center justify-center rounded-token text-ink-muted hover:bg-surface-2 hover:text-danger">
              <LogOut className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ filters */

function FilterBarShowcase({ mobile }: { mobile: boolean }) {
  const [user, setUser] = useState('todos')
  const [active, setActive] = useState('todas')
  const pills = [
    { k: 'todas', label: 'Todas' },
    { k: 'pend', label: 'Pendientes' },
    { k: 'ok', label: 'Completadas' },
    { k: 'err', label: 'Con error' },
  ]
  return (
    <div className="bg-surface border border-line rounded-token shadow-card p-3">
      <div className={cx('flex gap-3', mobile ? 'flex-col' : 'flex-row items-center')}>
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <Input placeholder="Buscar por proveedor, RUC o número…" className="pl-9" />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {pills.map((p) => (
            <button
              key={p.k}
              onClick={() => setActive(p.k)}
              className={cx(
                'px-3 py-1.5 rounded-full text-xs font-medium transition-all',
                active === p.k ? 'bg-brand text-white shadow-card' : 'bg-surface-2 text-ink-secondary hover:bg-line/60'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className={mobile ? 'w-full' : 'w-56'}>
          <Select
            value={user}
            onChange={setUser}
            options={userOptions}
            icon={<Filter className="w-4 h-4" />}
            searchable
          />
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ table + cards */

function DocsTable() {
  return (
    <div className="bg-surface border border-line rounded-token shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-brand-gradient text-white text-left">
              {['Estado', 'Fecha', 'Proveedor', 'Serie-Número', 'Tipo', 'Glosa', 'Total'].map((h) => (
                <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap text-xs uppercase tracking-wide">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {docs.map((d, i) => (
              <tr
                key={d.id}
                className={cx(
                  'border-t border-line transition-colors hover:bg-surface-2',
                  i % 2 === 1 && 'bg-surface-2/40'
                )}
              >
                <td className="px-4 py-3">
                  <StatusBadge status={d.status} />
                </td>
                <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">{fechaCorta(d.fecha)}</td>
                <td className="px-4 py-3 text-ink font-medium max-w-[220px] truncate">{d.vendor}</td>
                <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">{d.serie}</td>
                <td className="px-4 py-3 text-ink-secondary">{d.tipoDoc}</td>
                <td className="px-4 py-3 text-ink-muted max-w-[200px] truncate">{d.glosa}</td>
                <td className="px-4 py-3 text-right font-semibold text-ink whitespace-nowrap">{money(d.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function DocsCards() {
  return (
    <div className="grid grid-cols-1 gap-3">
      {docs.map((d) => (
        <div
          key={d.id}
          className="bg-surface border border-line rounded-token shadow-card p-3 flex gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="w-14 h-14 rounded-token-sm overflow-hidden flex-shrink-0">
            <DocThumb />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-ink truncate">{d.vendor}</p>
              <span className="font-bold text-ink whitespace-nowrap">{money(d.total)}</span>
            </div>
            <p className="text-xs text-ink-muted truncate">
              {d.serie} · {d.tipoDoc}
            </p>
            <div className="flex items-center justify-between mt-1.5">
              <StatusBadge status={d.status} />
              <span className="text-xs text-ink-muted">{fechaCorta(d.fecha)}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ caja chica cards */

function CajaChicaShowcase({ mobile }: { mobile: boolean }) {
  return (
    <div className={cx('grid gap-3', mobile ? 'grid-cols-1' : 'grid-cols-3')}>
      {cajaChica.map((d) => (
        <div
          key={d.id}
          className="group bg-surface border border-line rounded-token shadow-card overflow-hidden hover:shadow-pop transition-all active:scale-[0.99]"
        >
          <div className="h-28 relative">
            <DocThumb />
            <span className="absolute top-2 left-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-brand/90 text-white">
                <Wallet className="w-3 h-3" /> Caja Chica
              </span>
            </span>
            <span className="absolute top-2 right-2">
              <StatusBadge status={d.status} />
            </span>
          </div>
          <div className="p-3">
            <p className="font-semibold text-ink truncate">{d.vendor}</p>
            <p className="text-xs text-ink-muted truncate">
              {d.serie} · {d.tipoDoc}
            </p>
            <p className="text-xs text-ink-muted truncate mt-1">{d.glosa}</p>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-line">
              <span className="text-xs text-ink-muted">{fechaCorta(d.fecha)}</span>
              <span className="text-lg font-bold text-ink">{money(d.total)}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ form */

function FormShowcase({ mobile }: { mobile: boolean }) {
  const [tipo, setTipo] = useState('factura')
  const [caja, setCaja] = useState('4471')
  const [fecha, setFecha] = useState('2026-05-28')

  return (
    <div className={cx('bg-surface border border-line rounded-token shadow-card p-5', !mobile && 'max-w-2xl')}>
      <div className={cx('grid gap-4', mobile ? 'grid-cols-1' : 'grid-cols-2')}>
        <div>
          <Label>Tipo de documento</Label>
          <Select value={tipo} onChange={setTipo} options={tipoDocOptions} searchable={false} />
        </div>
        <div>
          <Label>N° de Caja Chica</Label>
          <Select value={caja} onChange={setCaja} options={cajaOptions} searchable={false} />
        </div>
        <div>
          <Label>Fecha de emisión</Label>
          <DatePicker value={fecha} onChange={setFecha} />
        </div>
        <div>
          <Label>Monto total (S/)</Label>
          <Input type="text" inputMode="decimal" placeholder="0.00" defaultValue="128.60" />
        </div>
        <div className={cx(!mobile && 'col-span-2')}>
          <Label>Glosa / descripción</Label>
          <Input placeholder="Ej. Útiles de oficina para la tienda" defaultValue="Útiles de oficina tienda" />
        </div>
        <div className={cx(!mobile && 'col-span-2')}>
          <Label>Comprobante</Label>
          <FileButton
            onChange={() => {}}
            label="Toca para tomar foto o subir imagen"
            hint="JPG, PNG o PDF · también desde la cámara"
            icon={<Camera className="w-5 h-5" />}
          />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 mt-5">
        <Button variant="ghost">Cancelar</Button>
        <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
          Guardar gasto
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ modal */

function ModalShowcase({ mobile }: { mobile: boolean }) {
  const [open, setOpen] = useState(false)
  const [caja, setCaja] = useState('4471')

  const Panel = (
    <div className="space-y-4">
      <div className="flex gap-3">
        <div className="w-16 h-16 rounded-token-sm overflow-hidden flex-shrink-0">
          <DocThumb />
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-ink truncate">Comercial San Martín S.A.C.</p>
          <p className="text-xs text-ink-muted">F001-4821 · Factura</p>
          <p className="text-lg font-bold text-ink mt-1">{money(128.6)}</p>
        </div>
      </div>
      <div>
        <Label>Selecciona la caja chica</Label>
        <Select value={caja} onChange={setCaja} options={cajaOptions} searchable={false} />
      </div>
      <div>
        <Label>Glosa</Label>
        <Input defaultValue="Útiles de oficina tienda" />
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      <Button variant="secondary" leftIcon={<Wallet className="w-4 h-4" />} onClick={() => setOpen(true)}>
        Abrir versión animada
      </Button>

      {/* Vista estática de la ventana (para apreciar el diseño en contexto) */}
      <div
        className={cx(
          'rounded-token-lg border border-line shadow-pop overflow-hidden bg-surface',
          mobile ? 'w-full' : 'max-w-md'
        )}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line bg-brand-gradient text-white">
          <h3 className="text-base font-semibold">Asignar a Caja Chica</h3>
          <X className="w-5 h-5 opacity-90" />
        </div>
        <div className="px-5 py-4">{Panel}</div>
        <div className="px-5 py-3 border-t border-line bg-surface-2 flex items-center justify-end gap-2">
          <Button variant="ghost">Cancelar</Button>
          <Button variant="primary">Confirmar</Button>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Asignar a Caja Chica"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              Confirmar
            </Button>
          </>
        }
      >
        {Panel}
      </Modal>
    </div>
  )
}

/* ------------------------------------------------------------------ palette / buttons */

function PaletteShowcase() {
  const swatches = [
    { name: 'Marca', cls: 'bg-brand' },
    { name: 'Acento', cls: 'bg-brand-gradient' },
    { name: 'Éxito', cls: 'bg-success' },
    { name: 'Aviso', cls: 'bg-warning' },
    { name: 'Error', cls: 'bg-danger' },
    { name: 'Info', cls: 'bg-info' },
  ]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {swatches.map((s) => (
          <div key={s.name} className="text-center">
            <div className={cx('w-16 h-16 rounded-token shadow-card', s.cls)} />
            <p className="text-xs text-ink-muted mt-1">{s.name}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary">Primario</Button>
        <Button variant="secondary">Secundario</Button>
        <Button variant="ghost">Sutil</Button>
        <Button variant="success">Aprobar</Button>
        <Button variant="danger">Rechazar</Button>
        <Button variant="primary" loading>
          Cargando
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ root */

export function Showcase({ mobile = false }: { mobile?: boolean }) {
  return (
    <>
      <HeaderShowcase mobile={mobile} />
      <main className={cx('mx-auto w-full px-4 py-8', mobile ? 'max-w-full' : 'max-w-6xl')}>
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-ink">Probador de estilos</h1>
          <p className="text-ink-muted mt-1">
            Estas son tus pantallas reales con el nuevo estilo. Cambia la dirección, el modo claro/oscuro y la vista
            celular/computadora desde la barra de arriba.
            <span className="text-ink-secondary"> Nada cambia de lugar — solo se ve mejor.</span>
          </p>
        </div>

        <Section title="Paleta y botones" desc="Los colores y acciones base de esta dirección.">
          <PaletteShowcase />
        </Section>

        <Section
          title="Barra de filtros"
          desc="Buscador, filtros de estado y selector de usuario (combobox premium, sin el menú feo del navegador)."
        >
          <FilterBarShowcase mobile={mobile} />
        </Section>

        <Section title="Listado de documentos" desc="Tabla densa en computadora · tarjetas cómodas en celular.">
          {mobile ? <DocsCards /> : <DocsTable />}
        </Section>

        <Section
          title="Caja Chica — tarjetas del vendedor"
          desc="Lo que verá el vendedor en su celular al subir comprobantes."
        >
          <CajaChicaShowcase mobile={mobile} />
        </Section>

        <Section
          title="Formulario de gasto"
          desc="Selector, calendario y subida de archivo, todos premium y manejados con el dedo."
        >
          <FormShowcase mobile={mobile} />
        </Section>

        <Section title="Ventana (modal)" desc="Ventana centrada en computadora · hoja inferior en celular.">
          <ModalShowcase mobile={mobile} />
        </Section>

        <div className="h-10" />
      </main>
    </>
  )
}
