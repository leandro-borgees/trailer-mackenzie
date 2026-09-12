import type { Perfil } from "@/lib/types";

// Perfil de demonstração — usado enquanto não há sessão real do Supabase Auth.
export const perfilMock: Perfil = {
  id: "demo-cliente-1",
  nome: "Camila",
  sobrenome: "Rocha",
  celular: "(11) 94321-5678",
  is_admin: false,
  notificacoes_cardapio: true,
  criado_em: "2026-02-01T12:00:00.000Z",
};

export const perfilAdminMock: Perfil = {
  id: "demo-admin-1",
  nome: "Dono",
  sobrenome: "do Trailler",
  celular: "(11) 90000-0000",
  is_admin: true,
  notificacoes_cardapio: false,
  criado_em: "2026-01-01T12:00:00.000Z",
};
