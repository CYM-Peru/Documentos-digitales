-- Nota de Crédito (NDC): vínculo de una NDC con la factura/documento que descuenta.
-- Aditivo y reversible. Las columnas nuevas no rompen el client Prisma anterior.
-- IMPORTANTE: ya aplicado en producción vía psql el 2026-06-01. Si se corre
-- `prisma migrate deploy`, los IF NOT EXISTS lo vuelven idempotente.

-- isCreditNote: marca el documento como una Nota de Crédito aplicada.
ALTER TABLE "invoice_system"."invoices"
  ADD COLUMN IF NOT EXISTS "isCreditNote" BOOLEAN NOT NULL DEFAULT false;

-- appliesToInvoiceId: id de la factura/documento (misma rendición/caja) al que se aplica la NDC.
ALTER TABLE "invoice_system"."invoices"
  ADD COLUMN IF NOT EXISTS "appliesToInvoiceId" TEXT;

-- FK self-referencial. ON DELETE SET NULL: si se borra la factura destino, la NDC NO se borra.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_appliesToInvoiceId_fkey'
  ) THEN
    ALTER TABLE "invoice_system"."invoices"
      ADD CONSTRAINT "invoices_appliesToInvoiceId_fkey"
      FOREIGN KEY ("appliesToInvoiceId")
      REFERENCES "invoice_system"."invoices"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS "invoices_appliesToInvoiceId_idx"
  ON "invoice_system"."invoices" ("appliesToInvoiceId");
CREATE INDEX IF NOT EXISTS "invoices_isCreditNote_idx"
  ON "invoice_system"."invoices" ("isCreditNote");

-- GRANT al rol de la app (gotcha del ecosistema: owner = postgres).
GRANT SELECT, INSERT, UPDATE, DELETE ON "invoice_system"."invoices" TO whatsapp_user;
