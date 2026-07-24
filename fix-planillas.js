const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  // Planillas aprobadas sin caja chica asignada de usuarios CodLocal 1
  const result = await prisma.movilidadPlanilla.updateMany({
    where: {
      estadoAprobacion: 'APROBADA',
      nroCajaChica: null,
      nroRendicion: null,
      user: {
        sede: {
          codLocal: '1'
        }
      }
    },
    data: {
      nroCajaChica: '201837',
      tipoOperacion: 'CAJA_CHICA'
    }
  });
  
  console.log("Planillas actualizadas:", result.count);
}
main().then(() => process.exit(0));
