'use client'

import { useState, useEffect } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import WelcomeScreen from '@/components/WelcomeScreen'
import { apiUrl, assetUrl } from '@/lib/api-url'

// Mensajes legibles para cada motivo de fallo del SSO (los pone portal-login en ?error=).
const SSO_ERROR_MESSAGES: Record<string, string> = {
  internal: 'No pudimos completar tu ingreso por un problema interno. Reintenta en unos segundos.',
  service_unavailable:
    'El servicio de Gestión Documentos no está disponible en este momento. Reintenta en unos segundos.',
  token_expired: 'Tu enlace de acceso expiró. Reintenta el ingreso.',
  invalid_token: 'El enlace de acceso no es válido. Reintenta el ingreso.',
  user_not_found: 'No tienes una cuenta de Gestión Documentos vinculada. Contacta a tu administrador.',
}
function ssoErrorMessage(code: string): string {
  return SSO_ERROR_MESSAGES[code] || 'No pudimos conectarte automáticamente. Reintenta el ingreso.'
}
// Estos motivos sí se pueden reintentar (un bote por clic); user_not_found no.
const SSO_RETRYABLE = new Set(['internal', 'service_unavailable', 'token_expired', 'invalid_token'])

export default function LoginPage() {
  const router = useRouter()
  const { status } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showWelcome, setShowWelcome] = useState(false)
  const [userName, setUserName] = useState('')
  const [redirecting, setRedirecting] = useState(true)
  // Motivo de fallo del SSO (de ?error=). Si está presente, NO se rebota al portal.
  const [ssoErrorCode, setSsoErrorCode] = useState('')

  // SSO Portal Azaleia: rebotar al portal salvo loop o ?skip_sso=1
  useEffect(() => {
    // Esperar a que NextAuth resuelva la cookie antes de decidir rebotar
    if (status === 'loading') return

    // Si la sesión ya está válida (p.ej. portal-login acaba de setear la cookie),
    // saltar al selector — esto rompe el loop /login portal cuando el counter
    // sso_retry se pierde en la cadena de redirects.
    if (status === 'authenticated') {
      setRedirecting(false)
      router.replace('/select-operation')
      return
    }

    try {
      // Logout intencional: el handleLogout marca este flag antes de signOut.
      // Si llegamos a /login con el flag puesto, NO rebotamos al portal con
      // ?app=cockpit (el portal aún tiene portal_token y el bridge volvería a
      // re-loguearnos). En su lugar, forzamos el logout en el portal con ?logout=1.
      const logoutPending = sessionStorage.getItem('logout_pending') === '1'
      if (logoutPending) {
        sessionStorage.removeItem('logout_pending')
        window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')
        return
      }

      const qs = new URLSearchParams(window.location.search)

      // DEFENSA ANTI-LOOP DURA: si volvimos del SSO con un ?error=, NO re-rebotar.
      // El ?error= lo pone portal-login en su redirect y SÍ sobrevive el round-trip
      // (a diferencia de sso_retry, que se pierde en gestiondocumentos-auto-login.html
      // y por eso el contador nunca frenaba → loop infinito ante BD caída).
      // Mostramos el motivo + reintento manual (un solo bote por clic). Ver
      // SSO_ERROR_MESSAGES / retrySso. Este guard hace imposible el bucle automático.
      const ssoErr = qs.get('error')
      if (ssoErr) {
        setSsoErrorCode(ssoErr)
        setRedirecting(false)
        return
      }

      const retry = parseInt(qs.get('sso_retry') || '0', 10) || 0
      const skipSSO = qs.get('skip_sso') === '1'
      if (skipSSO || retry >= 2) {
        setRedirecting(false)
        return
      }
      const portal = 'https://aplicaciones.azaleia.com.pe/'
      // No devolver el round-trip SSO a /login (esta página es el rebotador):
      // apuntar al home de Gestión Documentos, que consulta useSession y rutea a
      // select-operation. Evita el ping-pong portal /login para usuarios que
      // llegan sin portal_token previo (FIX doble login 2026-05-27).
      const returnUrl = 'https://aplicaciones.azaleia.com.pe/gestiondocumentos'
      const nextRetry = retry + 1
      window.location.replace(
        portal + '?app=cockpit&return=' + encodeURIComponent(returnUrl) + '&sso_retry=' + nextRetry
      )
    } catch (e) {
      setRedirecting(false)
    }
  }, [status, router])

  // Reintento manual del SSO: UN solo bote. Si el backend sigue caído, vuelve a
  // /login?error=... y el guard de arriba lo frena de nuevo (nunca hace loop solo).
  const retrySso = () => {
    setSsoErrorCode('')
    setRedirecting(true)
    const portal = 'https://aplicaciones.azaleia.com.pe/'
    const returnUrl = 'https://aplicaciones.azaleia.com.pe/gestiondocumentos'
    window.location.replace(portal + '?app=cockpit&return=' + encodeURIComponent(returnUrl) + '&sso_retry=1')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        setError('Credenciales inválidas')
        setLoading(false)
      } else {
        // Obtener el nombre del usuario de la sesión
        const response = await fetch(apiUrl('/api/auth/session'))
        const session = await response.json()

        setUserName(session?.user?.name || 'Usuario')
        setShowWelcome(true)
        // El loading se mantiene true para que no se vea el formulario detrás
      }
    } catch (err) {
      setError('Error al iniciar sesión')
      setLoading(false)
    }
  }

  const handleWelcomeComplete = () => {
    router.push('/select-operation')
    router.refresh()
  }

  // Mientras se está rebotando al portal, mostrar solo un spinner
  if (redirecting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-orange-500 border-r-transparent"></div>
          <p className="mt-4 text-sm text-slate-300">Conectando al Portal Azaleia…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Patrón geométrico elegante de fondo */}
      <div className="absolute inset-0 opacity-10">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `
            linear-gradient(30deg, #6366f1 12%, transparent 12.5%, transparent 87%, #6366f1 87.5%, #6366f1),
            linear-gradient(150deg, #6366f1 12%, transparent 12.5%, transparent 87%, #6366f1 87.5%, #6366f1),
            linear-gradient(30deg, #6366f1 12%, transparent 12.5%, transparent 87%, #6366f1 87.5%, #6366f1),
            linear-gradient(150deg, #6366f1 12%, transparent 12.5%, transparent 87%, #6366f1 87.5%, #6366f1),
            linear-gradient(60deg, rgba(99, 102, 241, 0.5) 25%, transparent 25.5%, transparent 75%, rgba(99, 102, 241, 0.5) 75%, rgba(99, 102, 241, 0.5)),
            linear-gradient(60deg, rgba(99, 102, 241, 0.5) 25%, transparent 25.5%, transparent 75%, rgba(99, 102, 241, 0.5) 75%, rgba(99, 102, 241, 0.5))
          `,
            backgroundSize: '80px 140px',
            backgroundPosition: '0 0, 0 0, 40px 70px, 40px 70px, 0 0, 40px 70px',
          }}
        />
      </div>

      {/* Luces ambientales sutiles */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-600/20 rounded-full blur-[120px] animate-pulse-slow" />
      <div
        className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-600/20 rounded-full blur-[120px] animate-pulse-slow"
        style={{ animationDelay: '1s' }}
      />

      <div className="w-full max-w-md relative z-10">
        {/* Logo and Title */}
        <div className="text-center mb-8 animate-fade-in-down">
          <div className="inline-flex items-center justify-center w-32 h-32 bg-white rounded-2xl shadow-2xl mb-6 transform hover:scale-110 transition-all duration-300 p-4">
            <img src={assetUrl('/azaleia-logo.svg')} alt="Azaleia Logo" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-300 via-purple-300 to-pink-300 bg-clip-text text-transparent mb-3 tracking-tight">
            Sistema de Gestión
            <br />
            de Documentos
          </h1>
          <p className="text-indigo-200/80 font-medium text-sm">Gestión inteligente con tecnología de IA</p>
        </div>

        {/* Aviso de fallo del SSO (anti-loop): cuando volvemos del portal con ?error=,
            mostramos el motivo y un reintento manual en vez de rebotar en bucle. */}
        {ssoErrorCode && (
          <div className="mb-6 bg-amber-500/15 border border-amber-400/50 rounded-3xl p-6 backdrop-blur-2xl shadow-2xl animate-fade-in-down">
            <div className="flex items-start gap-3">
              <svg
                className="w-6 h-6 flex-shrink-0 text-amber-300 mt-0.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4a2 2 0 00-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z"
                />
              </svg>
              <div className="flex-1">
                <p className="text-amber-100 font-semibold text-sm">No pudimos conectarte automáticamente</p>
                <p className="text-amber-100/90 text-sm mt-1">{ssoErrorMessage(ssoErrorCode)}</p>
                <div className="flex flex-wrap items-center gap-3 mt-4">
                  {SSO_RETRYABLE.has(ssoErrorCode) && (
                    <button
                      type="button"
                      onClick={retrySso}
                      className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold text-sm px-4 py-2.5 rounded-xl transition-all duration-200 transform hover:scale-[1.03] active:scale-[0.97] shadow-lg"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                      Reintentar ingreso
                    </button>
                  )}
                  <a
                    href="https://aplicaciones.azaleia.com.pe/"
                    className="inline-flex items-center gap-2 text-amber-200 hover:text-amber-100 font-medium text-sm transition-colors"
                  >
                    Volver al Portal Azaleia
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Login Card */}
        <div className="bg-white/10 backdrop-blur-2xl rounded-3xl shadow-2xl p-8 border border-white/20 animate-fade-in-up">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-red-500/20 border border-red-400/50 text-red-100 px-4 py-3 rounded-xl flex items-start gap-3 animate-shake backdrop-blur-xl">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="text-sm font-medium">{error}</span>
              </div>
            )}

            {/* Usuario o Email Input */}
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-semibold text-indigo-100">
                Usuario o correo
              </label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  <svg
                    className="w-5 h-5 text-indigo-300 group-focus-within:text-indigo-200 transition-colors"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                </div>
                <input
                  id="email"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full pl-12 pr-4 py-3.5 bg-white/10 border-2 border-white/20 rounded-xl focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 text-white placeholder:text-indigo-300/50 backdrop-blur-xl transition-all duration-200"
                  placeholder="AARROYO o tu@email.com"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-semibold text-indigo-100">
                  Contraseña
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-indigo-300 hover:text-indigo-200 font-medium transition-colors"
                >
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  <svg
                    className="w-5 h-5 text-indigo-300 group-focus-within:text-indigo-200 transition-colors"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                </div>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-12 pr-12 py-3.5 bg-white/10 border-2 border-white/20 rounded-xl focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 text-white placeholder:text-indigo-300/50 backdrop-blur-xl transition-all duration-200"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-indigo-300 hover:text-indigo-100 transition-colors"
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                      />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white py-3.5 rounded-xl font-semibold hover:from-indigo-600 hover:via-purple-600 hover:to-pink-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] shadow-xl hover:shadow-2xl mt-6 border border-white/20"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  Iniciando sesión...
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
                    />
                  </svg>
                  Iniciar Sesión
                </span>
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="text-center mt-6 animate-fade-in">
          <p className="text-sm text-indigo-200/80">
            ¿No tienes cuenta?
            <span className="block mt-1 font-semibold text-indigo-300">Contacta a tu administrador</span>
          </p>
        </div>
      </div>

      <style jsx>{`
        /* Fade animations */
        @keyframes fade-in-down {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fade-in-up {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes shake {
          0%,
          100% {
            transform: translateX(0);
          }
          10%,
          30%,
          50%,
          70%,
          90% {
            transform: translateX(-5px);
          }
          20%,
          40%,
          60%,
          80% {
            transform: translateX(5px);
          }
        }

        .animate-fade-in-down {
          animation: fade-in-down 0.6s ease-out;
        }

        .animate-fade-in-up {
          animation: fade-in-up 0.6s ease-out 0.2s both;
        }

        .animate-fade-in {
          animation: fade-in 0.6s ease-out 0.4s both;
        }

        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }
      `}</style>

      {/* Welcome Screen */}
      {showWelcome && <WelcomeScreen userName={userName} onComplete={handleWelcomeComplete} />}
    </div>
  )
}
