// O projeto Supabase ainda não foi criado (ver Pendências no CLAUDE.md), então
// a camada de dados (src/lib/data) usa isso pra decidir entre consultar o
// Supabase de verdade ou cair de volta pros dados mockados em src/lib/mock —
// sem precisar trocar código quando as credenciais forem configuradas.
export const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
