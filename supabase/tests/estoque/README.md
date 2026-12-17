# Regressão do estoque

Sobe um Postgres 17 descartável, monta o esquema com `fixture/` (tabelas e funções de produção em 2026-12-17, sem dado nenhum),
aplica `migrations-aplicadas/2026-12-17_estoque.sql` e roda: checkout, reserva, pagamento tardio, reenvio de webhook, iFood com e sem vínculo,
permissões entre lojas, taxa do gateway, estorno manual, concorrência com duas conexões e o rollback. Não fala com o Supabase.

No Windows, sem instalar nada no sistema (PowerShell, a partir da raiz do projeto):

```powershell
npm i --prefix $env:TEMP\mesaviva-pg @embedded-postgres/windows-x64@17.6.0-beta.15 pg@8
```

```powershell
$env:PG_DEPS="$env:TEMP\mesaviva-pg"; $env:PG_BIN="$env:PG_DEPS\node_modules\@embedded-postgres\windows-x64\native\bin"; node supabase/tests/estoque/rodar.mjs
```

Com um Postgres 17 já instalado, basta apontar `PG_BIN` pra pasta `bin` dele. A taxa do Mercado Pago no lado do app tem
teste próprio em `src/lib/pagamento/taxa.test.ts` (Vitest, roda no CI).
