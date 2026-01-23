/**
 * Utilidades para manejo de dinero sin errores de punto flotante
 *
 * PROBLEMA: En JavaScript, 0.1 + 0.2 = 0.30000000000000004
 * Esto causa problemas en cálculos financieros.
 *
 * SOLUCIÓN: Redondear siempre a 2 decimales para operaciones con dinero.
 */

/**
 * Redondea un número a 2 decimales (para moneda)
 * @param value - El valor a redondear
 * @returns El valor redondeado a 2 decimales
 */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Suma valores de dinero con precisión
 * @param values - Array de valores a sumar
 * @returns La suma redondeada a 2 decimales
 */
export function sumMoney(...values: number[]): number {
  const sum = values.reduce((acc, val) => acc + (val || 0), 0)
  return roundMoney(sum)
}

/**
 * Resta valores de dinero con precisión
 * @param minuend - El valor del que se resta
 * @param subtrahend - El valor a restar
 * @returns La diferencia redondeada a 2 decimales
 */
export function subtractMoney(minuend: number, subtrahend: number): number {
  return roundMoney(minuend - subtrahend)
}

/**
 * Multiplica valores de dinero con precisión (ej: cantidad * precio)
 * @param value - El valor base
 * @param multiplier - El multiplicador
 * @returns El producto redondeado a 2 decimales
 */
export function multiplyMoney(value: number, multiplier: number): number {
  return roundMoney(value * multiplier)
}

/**
 * Calcula el IGV de un subtotal
 * @param subtotal - El subtotal sin IGV
 * @param tasaIgv - La tasa de IGV (default 18%)
 * @returns El monto de IGV redondeado a 2 decimales
 */
export function calculateIGV(subtotal: number, tasaIgv: number = 18): number {
  return roundMoney(subtotal * (tasaIgv / 100))
}

/**
 * Calcula el subtotal a partir del total con IGV
 * @param total - El total con IGV incluido
 * @param tasaIgv - La tasa de IGV (default 18%)
 * @returns El subtotal redondeado a 2 decimales
 */
export function calculateSubtotalFromTotal(total: number, tasaIgv: number = 18): number {
  return roundMoney(total / (1 + tasaIgv / 100))
}

/**
 * Compara dos valores de dinero considerando tolerancia de redondeo
 * @param a - Primer valor
 * @param b - Segundo valor
 * @param tolerance - Tolerancia permitida (default 0.01)
 * @returns true si los valores son aproximadamente iguales
 */
export function moneyEquals(a: number, b: number, tolerance: number = 0.01): boolean {
  return Math.abs(roundMoney(a) - roundMoney(b)) <= tolerance
}
