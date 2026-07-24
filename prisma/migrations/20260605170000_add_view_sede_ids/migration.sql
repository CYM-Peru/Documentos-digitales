-- Sedes adicionales de SOLO-LECTURA por usuario (segregación Arica/Chilca).
-- No otorgan aprobación; la aprobación sigue atada a sedeId + rol.
ALTER TABLE "invoice_system"."users" ADD COLUMN IF NOT EXISTS "viewSedeIds" TEXT[] NOT NULL DEFAULT '{}';
