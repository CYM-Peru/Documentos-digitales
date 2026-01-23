/**
 * Helper para configuración de SQL Server
 * Centraliza la lógica de obtener credenciales y crear conexiones
 */

import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { SQL_SERVER_CONFIG } from '@/lib/constants'

interface SqlServerConnection {
  service: SqlServerService
  settings: {
    host: string
    database: string
    port: number
  }
}

/**
 * Obtiene una instancia de SqlServerService para una organización
 * @param organizationId - ID de la organización
 * @returns SqlServerService configurado o null si no está habilitado
 */
export async function getSqlServerService(
  organizationId: string
): Promise<SqlServerConnection | null> {
  const settings = await prisma.organizationSettings.findFirst({
    where: {
      organizationId,
      sqlServerEnabled: true,
    },
  })

  if (!settings?.sqlServerHost) {
    return null
  }

  const service = new SqlServerService({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase!,
    user: decrypt(settings.sqlServerUser!),
    password: decrypt(settings.sqlServerPassword!),
    port: settings.sqlServerPort || SQL_SERVER_CONFIG.defaultPort,
    encrypt: settings.sqlServerEncrypt,
    trustServerCertificate: settings.sqlServerTrustCert,
  })

  return {
    service,
    settings: {
      host: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase!,
      port: settings.sqlServerPort || SQL_SERVER_CONFIG.defaultPort,
    },
  }
}

/**
 * Ejecuta una operación con SQL Server y cierra la conexión automáticamente
 * @param organizationId - ID de la organización
 * @param operation - Función async que recibe el SqlServerService
 * @returns El resultado de la operación o null si SQL Server no está configurado
 */
export async function withSqlServer<T>(
  organizationId: string,
  operation: (service: SqlServerService) => Promise<T>
): Promise<T | null> {
  const connection = await getSqlServerService(organizationId)

  if (!connection) {
    return null
  }

  try {
    return await operation(connection.service)
  } finally {
    try {
      await connection.service.close()
    } catch (closeError) {
      console.error('Error cerrando conexión SQL Server:', closeError)
    }
  }
}

/**
 * Verifica si SQL Server está habilitado para una organización
 * @param organizationId - ID de la organización
 * @returns true si SQL Server está habilitado y configurado
 */
export async function isSqlServerEnabled(organizationId: string): Promise<boolean> {
  const settings = await prisma.organizationSettings.findFirst({
    where: {
      organizationId,
      sqlServerEnabled: true,
    },
    select: {
      sqlServerHost: true,
    },
  })

  return !!settings?.sqlServerHost
}
