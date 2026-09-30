import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { geocodificarEndereco } from "@/lib/entrega/geocodificar";
import { normalizarFaixas, validarFaixas } from "@/lib/entrega/faixas";

// Salva as regras de entrega da loja. Roda no servidor porque a localização da loja (lat/lng) sai do
// CEP cadastrado e não pode vir do client. Só o admin da loja (is_admin_da_loja); o update ainda
// passa pela RLS de loja_config.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const c = (await request.json().catch(() => ({}))) as {
    lojaId?: string;
    ativa?: boolean;
    modo?: string;
    raioMaxKm?: number | null;
    faixas?: unknown;
    pedidoMinimo?: number;
    acrescimoMin?: number;
  };
  if (!c.lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const { data: souAdmin, error: erroAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: c.lojaId });
  if (erroAdmin) return NextResponse.json({ error: erroAdmin.message }, { status: 500 });
  if (!souAdmin) return NextResponse.json({ error: "Acesso negado." }, { status: 403 });

  if (c.modo && c.modo !== "propria") {
    return NextResponse.json({ error: "Entrega parceira ainda não está disponível. Use a entrega própria." }, { status: 400 });
  }

  const faixas = normalizarFaixas(c.faixas);
  const raio = c.raioMaxKm == null || c.raioMaxKm === 0 ? null : Number(c.raioMaxKm);
  const pedidoMinimo = Number(c.pedidoMinimo ?? 0);
  const acrescimo = Math.round(Number(c.acrescimoMin ?? 20));
  if (raio != null && !(raio > 0 && raio <= 200)) return NextResponse.json({ error: "Raio máximo inválido." }, { status: 400 });
  if (!(pedidoMinimo >= 0 && pedidoMinimo <= 10000)) return NextResponse.json({ error: "Pedido mínimo inválido." }, { status: 400 });
  if (!(acrescimo >= 0 && acrescimo <= 240)) return NextResponse.json({ error: "Acréscimo de tempo inválido." }, { status: 400 });

  let aviso: string | null = null;
  const campos: Record<string, unknown> = {
    entrega_ativa: !!c.ativa,
    entrega_modo: "propria",
    entrega_parceira: null,
    raio_max_km: raio,
    faixas_entrega: faixas,
    pedido_minimo_entrega: pedidoMinimo,
    entrega_acrescimo_min: acrescimo,
  };

  if (c.ativa) {
    const erroFaixas = validarFaixas(faixas);
    if (erroFaixas) return NextResponse.json({ error: erroFaixas }, { status: 400 });

    // a localização da loja vem do CEP do endereço cadastrado em Configurações
    const { data: cfg, error: erroCfg } = await supabase.from("loja_config").select("endereco_cep, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, endereco_uf").eq("loja_id", c.lojaId).maybeSingle();
    if (erroCfg) return NextResponse.json({ error: erroCfg.message }, { status: 500 });
    if (!cfg?.endereco_cep) {
      return NextResponse.json({ error: "Cadastre o CEP do endereço da loja (painel acima) antes de ligar a entrega." }, { status: 400 });
    }
    const local = await geocodificarEndereco({
      cep: cfg.endereco_cep,
      logradouro: cfg.endereco_logradouro ?? undefined,
      numero: cfg.endereco_numero ?? undefined,
      bairro: cfg.endereco_bairro ?? undefined,
      cidade: cfg.endereco_cidade ?? undefined,
      uf: cfg.endereco_uf ?? undefined,
    });
    if (!local) {
      return NextResponse.json({ error: "Não conseguimos localizar o endereço da loja. Confira o CEP, a rua e a cidade e tente de novo." }, { status: 422 });
    }
    campos.loja_lat = local.lat;
    campos.loja_lng = local.lng;
    aviso =
      local.precisao === "cep"
        ? "Atenção: não achamos a rua no mapa; usamos a coordenada do CEP, que pode ser o centro da cidade e deixar as taxas imprecisas."
        : null;
  }

  const { error } = await supabase.from("loja_config").update(campos).eq("loja_id", c.lojaId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, aviso });
}
