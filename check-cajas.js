const { PrismaClient } = require("@prisma/client");
const { SqlServerService } = require("./src/services/sqlserver");
const { decrypt } = require("./src/lib/encryption");

const prisma = new PrismaClient();

async function main() {
  const settings = await prisma.organizationSettings.findFirst({
    where: { sqlServerEnabled: true }
  });
  
  if (settings === null || settings.sqlServerHost === null) {
    console.log("SQL Server no configurado");
    return;
  }
  
  const sqlService = new SqlServerService({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase,
    user: decrypt(settings.sqlServerUser),
    password: decrypt(settings.sqlServerPassword),
    port: settings.sqlServerPort || 1433,
    encrypt: settings.sqlServerEncrypt,
    trustServerCertificate: settings.sqlServerTrustCert,
  });
  
  console.log("Buscando cajas chicas abiertas para CodLocal 1...");
  const cajasChicas = await sqlService.getCajasChicasByCodLocal("1", true);
  
  console.log("Cajas chicas abiertas para CodLocal 1:");
  cajasChicas.forEach(cc => {
    console.log("  NroRend:", cc.NroRend, "CodUserAsg:", cc.CodUserAsg, "Estado:", cc.CodEstado);
  });
  
  await sqlService.close();
}
main().then(() => process.exit(0));
