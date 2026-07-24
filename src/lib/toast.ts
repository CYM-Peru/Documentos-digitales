/**
 * Helper de notificaciones toast usando SILEO.
 * Reemplaza todos los alert() del frontend.
 */
import { sileo } from 'sileo'

export const toast = {
  success(message: string) {
    sileo.success({ title: message })
  },
  error(message: string) {
    sileo.error({ title: message })
  },
  warning(message: string) {
    sileo.warning({ title: message })
  },
  info(message: string) {
    sileo.info({ title: message })
  },
}
