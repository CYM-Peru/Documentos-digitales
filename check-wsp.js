const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

async function main() {
  const s = await p.notificationSettings.findFirst();
  if (s === null) {
    console.log("NO HAY NotificationSettings en la BD");
  } else {
    console.log("=== NOTIFICATION SETTINGS ===");
    console.log("enabled:", s.enabled);
    console.log("notifyOnNewPlanilla:", s.notifyOnNewPlanilla);
    console.log("notifyOnApproval:", s.notifyOnApproval);
    console.log("notifyOnRejection:", s.notifyOnRejection);
    console.log("whatsappEnabled:", s.whatsappEnabled);
    console.log("whatsappApiUrl:", s.whatsappApiUrl ? "OK configurado" : "VACIO");
    console.log("whatsappApiKey:", s.whatsappApiKey ? "OK configurado" : "VACIO");
    console.log("whatsappInstanceName:", s.whatsappInstanceName || "VACIO");
  }

  const approvers = await p.user.findMany({
    where: { role: { in: ["APROBADOR", "SUPER_ADMIN"] }, active: true },
    select: { name: true, role: true, phone: true, email: true }
  });
  console.log("\n=== APROBADORES ===");
  for (const a of approvers) {
    console.log(a.name, "|", a.role, "| phone:", a.phone || "SIN TELEFONO");
  }

  const sedeConfigs = await p.sedeNotificationConfig.findMany({
    include: { sede: { select: { nombre: true } } }
  });
  console.log("\n=== SEDE NOTIFICATION CONFIGS ===");
  if (sedeConfigs.length === 0) console.log("(ninguna configurada)");
  for (const c of sedeConfigs) {
    console.log(c.sede.nombre, "| phones:", c.approverPhones || "VACIO", "| override:", c.overrideGlobal);
  }

  // Check env vars
  console.log("\n=== ENV VARS ===");
  console.log("EVOLUTION_API_URL:", process.env.EVOLUTION_API_URL ? "OK" : "NO SET");
  console.log("EVOLUTION_API_KEY:", process.env.EVOLUTION_API_KEY ? "OK" : "NO SET");
  console.log("EVOLUTION_INSTANCE_NAME:", process.env.EVOLUTION_INSTANCE_NAME || "NO SET");
  console.log("WHATSAPP_NOTIFICATIONS_ENABLED:", process.env.WHATSAPP_NOTIFICATIONS_ENABLED || "NO SET");

  await p.$disconnect();
}
main();
