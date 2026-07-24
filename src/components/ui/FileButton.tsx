'use client'

import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { cx } from './cx'

interface FileButtonProps {
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  accept?: string
  multiple?: boolean
  capture?: boolean | 'user' | 'environment'
  disabled?: boolean
  variant?: 'dropzone' | 'button'
  label?: string
  hint?: string
  icon?: React.ReactNode
  className?: string
}

/**
 * Reemplazo premium del `<input type="file">` nativo. Conserva el `onChange`
 * original (mismo evento). Variante dropzone (drag & drop) o botón compacto.
 */
export function FileButton({
  onChange,
  accept = 'image/*',
  multiple,
  capture,
  disabled,
  variant = 'dropzone',
  label = 'Subir archivo',
  hint,
  icon,
  className,
}: FileButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const open = () => inputRef.current?.click()

  const hidden = (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      multiple={multiple}
      capture={capture as never}
      disabled={disabled}
      onChange={onChange}
      className="hidden"
    />
  )

  if (variant === 'button') {
    return (
      <>
        <button
          type="button"
          disabled={disabled}
          onClick={open}
          className={cx(
            'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-token text-sm font-medium',
            'bg-surface text-ink border border-line hover:bg-surface-2 transition-all active:scale-[0.98] disabled:opacity-50',
            className
          )}
        >
          {icon || <Upload className="w-4 h-4" />} {label}
        </button>
        {hidden}
      </>
    )
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={open}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (inputRef.current && e.dataTransfer.files?.length) {
            inputRef.current.files = e.dataTransfer.files
            onChange({ target: inputRef.current } as unknown as React.ChangeEvent<HTMLInputElement>)
          }
        }}
        className={cx(
          'w-full flex flex-col items-center justify-center gap-2 p-6 rounded-token-lg border-2 border-dashed transition-all text-center disabled:opacity-50',
          drag ? 'border-brand bg-brand/5' : 'border-line bg-surface-2 hover:border-brand/50 hover:bg-brand/5',
          className
        )}
      >
        <span className="w-11 h-11 rounded-full bg-brand/10 text-brand flex items-center justify-center">
          {icon || <Upload className="w-5 h-5" />}
        </span>
        <span className="text-sm font-medium text-ink">{label}</span>
        {hint && <span className="text-xs text-ink-muted">{hint}</span>}
      </button>
      {hidden}
    </>
  )
}
