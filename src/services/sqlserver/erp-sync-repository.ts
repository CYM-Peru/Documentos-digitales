import { SqlServerBase } from './base'
import { createLogger } from '@/lib/logger'

const log = createLogger('ErpSyncRepository')

/**
 * Job de SQL Agent del ERP (AzaleiaPeru) que, cada 2 minutos, ejecuta el SP
 * `Azl_PcdConInsertaCajaChicaIA`. Ese SP mueve los documentos de la tabla
 * intermedia `CntCtaCajaChicaDocumentosIA` (donde Gestión Documentos los inserta)
 * a la tabla contable final `CntCtaCajaChicaDetalles`.
 *
 * Si ese job se queda colgado (caso 2026-05-26: ~2h atascado en CXPACKET),
 * los documentos dejan de pasar al contable. Liberarlo = detener la corrida
 * colgada y relanzarla.
 */
const JOB_NAME = 'POS - TareaCada2minutos'

/** Minutos que puede correr el job antes de considerarlo atascado (normal: ~1 min). */
const STUCK_THRESHOLD_MIN = 5

export interface ErpSyncStatus {
  jobName: string
  /** 'YYYY-MM-DD HH:MM' (hora del servidor del ERP) de la última corrida OK. */
  lastSuccessAt: string | null
  /** Minutos transcurridos desde la última corrida OK (diferencia calculada en el servidor). */
  lastSuccessMinutesAgo: number | null
  /** El job está corriendo ahora (la corrida más reciente no terminó). */
  isRunning: boolean
  /** Minutos que lleva corriendo la corrida actual. */
  runningMinutes: number | null
  /** El job lleva atascado más del umbral. */
  stuck: boolean
  /** Documentos en la intermedia que aún no pasaron al contable. */
  pendingDocs: number
}

export class ErpSyncRepository extends SqlServerBase {
  /**
   * Estado de la sincronización con el contable: última corrida OK del job,
   * si está corriendo/atascado y cuántos documentos esperan pasar al contable.
   * Todas las diferencias de tiempo se calculan en el servidor (DATEDIFF) para
   * evitar problemas de zona horaria.
   */
  async getStatus(): Promise<ErpSyncStatus> {
    const pool = await this.getPool()

    // Última corrida exitosa (step 0 = resultado del job, run_status 1 = éxito)
    const lastOk = await pool.request().query(`
      SELECT TOP 1
        CONVERT(varchar(16), msdb.dbo.agent_datetime(h.run_date, h.run_time), 120) AS lastSuccessAt,
        DATEDIFF(MINUTE, msdb.dbo.agent_datetime(h.run_date, h.run_time), GETDATE()) AS minutesAgo
      FROM msdb.dbo.sysjobhistory h
      JOIN msdb.dbo.sysjobs j ON j.job_id = h.job_id
      WHERE j.name = N'${JOB_NAME}' AND h.step_id = 0 AND h.run_status = 1
      ORDER BY h.run_date DESC, h.run_time DESC
    `)

    // Estado de la corrida más reciente (stop NULL = sigue activa)
    const activity = await pool.request().query(`
      SELECT TOP 1
        CASE WHEN ja.stop_execution_date IS NULL AND ja.start_execution_date IS NOT NULL THEN 1 ELSE 0 END AS isRunning,
        CASE WHEN ja.stop_execution_date IS NULL AND ja.start_execution_date IS NOT NULL
             THEN DATEDIFF(MINUTE, ja.start_execution_date, GETDATE()) ELSE NULL END AS runningMinutes
      FROM msdb.dbo.sysjobactivity ja
      JOIN msdb.dbo.sysjobs j ON j.job_id = ja.job_id
      WHERE j.name = N'${JOB_NAME}'
      ORDER BY ja.session_id DESC
    `)

    // Documentos en la intermedia que aún NO pasaron al contable (misma lógica del SP del ERP)
    const pending = await pool.request().query(`
      SELECT COUNT(*) AS pendientes
      FROM [dbo].[CntCtaCajaChicaDocumentosIA] A
      LEFT JOIN (
        SELECT NroRend, CodLocal, NroSerie, NroDoc
        FROM [dbo].[CntCtaCajaChicaDetalles] WHERE YEAR(FchDoc) >= 2025
      ) C
        ON A.NroRend = C.NroRend AND A.CodLocal = C.CodLocal
        AND LEFT(A.[Serie-Número], 4) = C.NroSerie
        AND RIGHT('00000000' + SUBSTRING(A.[Serie-Número], 6, 8), 8) = C.NroDoc
      WHERE C.NroSerie IS NULL AND A.NroRend > 0 AND CHARINDEX('@', A.Usuario) > 0
        AND A.NroRend IN (
          SELECT NroRend FROM [dbo].[CntCtaCajaChica]
          WHERE CodEstado = '00' AND YEAR(FchReg) >= 2025 AND CodLocal IN (1, 11)
        )
    `)

    const act = activity.recordset[0] || {}
    const isRunning = act.isRunning === 1
    const runningMinutes: number | null = act.runningMinutes ?? null

    return {
      jobName: JOB_NAME,
      lastSuccessAt: lastOk.recordset[0]?.lastSuccessAt ?? null,
      lastSuccessMinutesAgo: lastOk.recordset[0]?.minutesAgo ?? null,
      isRunning,
      runningMinutes,
      stuck: isRunning && (runningMinutes ?? 0) >= STUCK_THRESHOLD_MIN,
      pendingDocs: pending.recordset[0]?.pendientes ?? 0,
    }
  }

  /**
   * Destraba la sincronización: detiene la corrida actual del job (posiblemente colgada)
   * y la relanza de inmediato para que el SP vuelva a postear al contable.
   * Equivale a: `EXEC sp_stop_job` + espera + `EXEC sp_start_job`.
   */
  async release(): Promise<{ stopped: boolean; started: boolean }> {
    const pool = await this.getPool()
    let stopped = false

    // 1) Detener la corrida actual. Si el job NO estaba corriendo, sp_stop_job
    //    lanza error: lo tratamos como no-fatal (igual relanzamos).
    try {
      await pool.request().query(`EXEC msdb.dbo.sp_stop_job @job_name = N'${JOB_NAME}'`)
      stopped = true
      log.info(`Job detenido: ${JOB_NAME}`)
    } catch (e: any) {
      log.warn(`sp_stop_job (no fatal): ${e.message}`)
    }

    // 2) Esperar a que SQL Agent libere la corrida antes de relanzar.
    await new Promise((r) => setTimeout(r, 5000))

    // 3) Relanzar el job ya, sin esperar el ciclo de 2 minutos.
    try {
      await pool.request().query(`EXEC msdb.dbo.sp_start_job @job_name = N'${JOB_NAME}'`)
      log.info(`Job relanzado: ${JOB_NAME}`)
      return { stopped, started: true }
    } catch (e: any) {
      log.error(`sp_start_job falló: ${e.message}`)
      throw new Error(`No se pudo relanzar la sincronización del ERP: ${e.message}`)
    }
  }
}
