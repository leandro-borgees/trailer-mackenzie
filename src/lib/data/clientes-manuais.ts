import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export interface ClienteManual {
  id: string;
  nome: string;
  celular: string | null;
  email: string | null;
  endereco: string | null;
  observacoes: string | null;
  cpf: string | null;
  data_nascimento: string | null;
  criado_em: string;
}

// Leitura server-side. Se a migration clientes_manuais ainda não foi aplicada
// no banco, devolve lista vazia em vez de derrubar a tela de Clientes.
export async function getClientesManuais(lojaId: string): Promise<ClienteManual[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoClientesManuais;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("clientes_manuais")
    .select("id, nome, celular, email, endereco, observacoes, cpf, data_nascimento, criado_em")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) {
    console.error("clientes_manuais:", error.message);
    return [];
  }
  return data ?? [];
}
