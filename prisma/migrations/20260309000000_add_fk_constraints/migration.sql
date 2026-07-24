-- AddForeignKey: MovimientoSaldo.realizadoPorId -> User.id (SetNull on delete)
ALTER TABLE "invoice_system"."movimientos_saldo"
  ADD CONSTRAINT "movimientos_saldo_realizadoPorId_fkey"
  FOREIGN KEY ("realizadoPorId") REFERENCES "invoice_system"."users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex for realizadoPorId (if not exists)
CREATE INDEX IF NOT EXISTS "movimientos_saldo_realizadoPorId_idx"
  ON "invoice_system"."movimientos_saldo"("realizadoPorId");

-- AddForeignKey: PasswordResetToken.userId -> User.id (Cascade on delete)
ALTER TABLE "invoice_system"."password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "invoice_system"."users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
