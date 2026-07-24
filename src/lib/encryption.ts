import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'
import CryptoJS from 'crypto-js'

if (!process.env.ENCRYPTION_KEY) {
  throw new Error('ENCRYPTION_KEY environment variable is required but not set')
}

const ENCRYPTION_KEY: string = process.env.ENCRYPTION_KEY

// Prefijo para identificar datos encriptados con el nuevo algoritmo
const V2_PREFIX = 'v2:'

// Derivar key de 32 bytes usando scrypt (mucho más seguro que EVP_BytesToKey/MD5)
// Salt fijo derivado del ENCRYPTION_KEY para consistencia
const DERIVED_KEY = scryptSync(ENCRYPTION_KEY, 'invoice-system-salt', 32)

/**
 * Encripta con AES-256-GCM (nuevo formato seguro)
 * Formato de salida: "v2:" + base64(iv + authTag + ciphertext)
 */
function encryptV2(text: string): string {
  const iv = randomBytes(12) // GCM usa 12 bytes de IV
  const cipher = createCipheriv('aes-256-gcm', DERIVED_KEY, iv)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  // iv (12) + authTag (16) + ciphertext
  const combined = Buffer.concat([iv, authTag, encrypted])
  return V2_PREFIX + combined.toString('base64')
}

/**
 * Desencripta datos en formato V2 (AES-256-GCM)
 */
function decryptV2(encryptedText: string): string {
  const data = Buffer.from(encryptedText.slice(V2_PREFIX.length), 'base64')
  const iv = data.subarray(0, 12)
  const authTag = data.subarray(12, 28)
  const ciphertext = data.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', DERIVED_KEY, iv)
  decipher.setAuthTag(authTag)
  return decipher.update(ciphertext) + decipher.final('utf8')
}

/**
 * Desencripta con CryptoJS (formato legacy para datos existentes)
 */
function decryptLegacy(encryptedText: string): string {
  const bytes = CryptoJS.AES.decrypt(encryptedText, ENCRYPTION_KEY)
  return bytes.toString(CryptoJS.enc.Utf8)
}

/**
 * Encripta texto. Siempre usa el formato V2 (AES-256-GCM)
 */
export function encrypt(text: string): string {
  return encryptV2(text)
}

/**
 * Desencripta texto. Intenta V2 primero, luego fallback a CryptoJS legacy.
 * Esto permite migración gradual sin romper datos existentes.
 */
export function decrypt(encryptedText: string): string {
  try {
    if (encryptedText.startsWith(V2_PREFIX)) {
      return decryptV2(encryptedText)
    }
    // Fallback a CryptoJS para datos legacy
    return decryptLegacy(encryptedText)
  } catch {
    console.error('Decryption failed - invalid encrypted data or key mismatch')
    return ''
  }
}

export function encryptObject(obj: unknown): string {
  return encrypt(JSON.stringify(obj))
}

export function decryptObject<T>(encryptedText: string): T | null {
  try {
    const decrypted = decrypt(encryptedText)
    return decrypted ? JSON.parse(decrypted) : null
  } catch {
    console.error('Object decryption failed - invalid JSON or encryption key')
    return null
  }
}
