// Operações fiscais no servidor. Tudo com service_role e SEMPRE filtrado por loja_id (a rota já conferiu o admin).
// Certificado e senha passam direto para o Focus: nunca são gravados nem registrados em log.
import { lerCupom, type DadosCupom } from "@/lib/impressao/danfe";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { cnpjValido, soDigitos } from "@/lib/documento";
import { podeCancelar } from "./cancelamento";
import { criarClienteFocus, ErroFocus, type Ambiente, type ResultadoNota } from "./focus";
import { criarClienteEmpresasFocus, ErroFocusEmpresas, type DadosEmpresa } from "./focus-empresas";
import { montarPayloadNfce, type ItemNota } from "./nfce";
import type { EstadoFiscal, NotaFiscal } from "./tipos";

type Banco = ReturnType<typeof createServiceRoleClient>;
export class ErroFiscal extends Error {
  constructor(mensagem: string, public erros: string[] = []) {
    super(mensagem);
  }
}

const BASE_ARQUIVOS: Record<Ambiente, string> = { homologacao: "https://homologacao.focusnfe.com.br", producao: "https://api.focusnfe.com.br" };
const COLUNAS_NOTA = "id, pedido_id, ambiente, status, numero, serie, motivo_rejeicao, caminho_danfe, autorizada_em, criado_em";
const hoje = () => new Date().toISOString().slice(0, 10);

// Liberação por loja (FISCAL_LOJAS, padrão loja-teste) e nota com valor fiscal só com FISCAL_PRODUCAO=1.
const lojasLiberadas = () => (process.env.FISCAL_LOJAS ?? "loja-teste").split(",").map((s) => s.trim());
async function lojaLiberada(db: Banco, lojaId: string) {
  if (!process.env.FOCUS_NFE_TOKEN_PRINCIPAL) return false;
  const { data } = await db.from("lojas").select("slug").eq("id", lojaId).maybeSingle();
  return !!data && lojasLiberadas().includes(data.slug);
}
async function exigirLiberada(db: Banco, lojaId: string) {
  if (!(await lojaLiberada(db, lojaId))) throw new ErroFiscal("O emissor de notas ainda não foi ativado para esta loja.");
}
function exigirAmbiente(ambiente: string) {
  if (ambiente === "producao" && process.env.FISCAL_PRODUCAO !== "1") throw new ErroFiscal("A nota com valor fiscal ainda não foi liberada. Use o ambiente de teste.");
}

async function lerEmpresa(db: Banco, lojaId: string) {
  const { data, error } = await db.from("fiscal_empresas").select("*").eq("loja_id", lojaId).maybeSingle();
  if (error) throw new ErroFiscal("A nota fiscal ainda não está disponível.");
  return data;
}

export async function estadoFiscal(lojaId: string): Promise<EstadoFiscal> {
  const db = createServiceRoleClient();
  const empresa = await lerEmpresa(db, lojaId);
  const { data: notas } = await db.from("notas_fiscais").select(COLUNAS_NOTA).eq("loja_id", lojaId).order("criado_em", { ascending: false }).limit(300);
  return {
    ativo: await lojaLiberada(db, lojaId),
    cadastrada: !!empresa?.focus_empresa_id,
    certificadoValidade: empresa?.certificado_validade ?? null,
    cscProducao: !!empresa?.csc_producao,
    cscHomologacao: !!empresa?.csc_homologacao,
    tokenHomologacao: !!empresa?.token_homologacao,
    tokenProducao: !!empresa?.token_producao,
    notas: (notas ?? []).map(({ caminho_danfe, ...n }) => ({
      ...n,
      cupom: caminho_danfe ? `${BASE_ARQUIVOS[n.ambiente as Ambiente]}${caminho_danfe}` : null,
    })) as NotaFiscal[],
  };
}

/** Cria ou atualiza a empresa da loja no Focus com o cadastro salvo (e certificado/CSC, se vierem). */
export async function sincronizarEmpresa(lojaId: string, certificado: DadosEmpresa["certificado"] = null): Promise<string> {
  const tokenPrincipal = process.env.FOCUS_NFE_TOKEN_PRINCIPAL;
  if (!tokenPrincipal) throw new ErroFiscal("O emissor de notas ainda não foi ativado pelo TeiFood.");
  const db = createServiceRoleClient();
  await exigirLiberada(db, lojaId);
  const { data: loja } = await db.from("loja_fiscal").select("*").eq("loja_id", lojaId).maybeSingle();
  if (!loja?.razao_social) throw new ErroFiscal("Preencha os dados da empresa primeiro.");
  if (!loja.regime_tributario) throw new ErroFiscal("Escolha o regime tributário.");
  if (!loja.logradouro || !loja.numero || !loja.bairro || !loja.municipio || !loja.uf || !loja.cep) throw new ErroFiscal("Complete o endereço da empresa.");

  let empresa = await lerEmpresa(db, lojaId);
  // depois de criada no Focus o CNPJ não muda, mesmo que o cadastro da loja seja editado
  const cnpj: string = empresa?.focus_empresa_id ? empresa.cnpj : soDigitos(loja.cnpj ?? "");
  if (!cnpjValido(cnpj)) throw new ErroFiscal("CNPJ inválido.");
  if (empresa?.focus_empresa_id && soDigitos(loja.cnpj ?? "") !== cnpj) {
    throw new ErroFiscal("O CNPJ não pode ser trocado depois do cadastro no emissor. Volte ao CNPJ anterior ou fale com o suporte.");
  }
  // reserva o CNPJ para esta loja antes de falar com o Focus
  const { error: erroReserva } = await db.from("fiscal_empresas").upsert({ loja_id: lojaId, cnpj }, { onConflict: "loja_id" });
  if (erroReserva) throw new ErroFiscal(erroReserva.code === "23505" ? "Este CNPJ já está em outra loja." : "Não foi possível salvar. Tente de novo.");
  empresa = await lerEmpresa(db, lojaId);

  const dados: DadosEmpresa = {
    razaoSocial: loja.razao_social,
    nomeFantasia: loja.nome_fantasia,
    cnpj,
    inscricaoEstadual: loja.inscricao_estadual,
    regime: loja.regime_tributario,
    logradouro: loja.logradouro,
    numero: loja.numero,
    complemento: loja.complemento,
    bairro: loja.bairro,
    municipio: loja.municipio,
    uf: loja.uf,
    cep: loja.cep,
    habilitaNfe: false,
    habilitaNfce: !!loja.habilita_nfce,
    habilitaNfse: false,
    certificado,
    nfce: {
      cscProducao: empresa!.csc_producao,
      idTokenProducao: empresa!.id_token_producao,
      cscHomologacao: empresa!.csc_homologacao,
      idTokenHomologacao: empresa!.id_token_homologacao,
    },
  };

  const focus = criarClienteEmpresasFocus({ tokenPrincipal });
  let resposta;
  try {
    resposta = empresa!.focus_empresa_id ? await focus.atualizar(empresa!.focus_empresa_id, dados) : await focus.criar(dados);
  } catch (e) {
    throw new ErroFiscal(`O emissor recusou o cadastro: ${e instanceof ErroFocusEmpresas ? e.message : "sem resposta. Tente de novo."}`);
  }
  const id = resposta.id ?? empresa!.focus_empresa_id;
  if (!id) throw new ErroFiscal("O emissor não devolveu o identificador da empresa.");
  if (!resposta.tokenHomologacao || !resposta.tokenProducao) {
    const consultada = await focus.consultar(id).catch(() => null);
    if (consultada) {
      resposta.tokenHomologacao ??= consultada.tokenHomologacao;
      resposta.tokenProducao ??= consultada.tokenProducao;
      resposta.certificadoValidoAte ??= consultada.certificadoValidoAte;
    }
  }
  const validade = resposta.certificadoValidoAte ?? empresa!.certificado_validade ?? null;
  const { error } = await db
    .from("fiscal_empresas")
    .update({
      focus_empresa_id: id,
      token_homologacao: resposta.tokenHomologacao ?? empresa!.token_homologacao,
      token_producao: resposta.tokenProducao ?? empresa!.token_producao,
      certificado_validade: validade,
      atualizado_em: new Date().toISOString(),
    })
    .eq("loja_id", lojaId);
  if (error) throw new ErroFiscal("Cadastrado no emissor, mas não foi possível registrar. Salve de novo.");
  if (!validade || validade < hoje()) return "Cadastro enviado. Falta o certificado digital A1 válido.";
  return "Cadastro enviado ao emissor.";
}

export async function salvarCsc(lojaId: string, ambiente: Ambiente, csc: string, idToken: string): Promise<string> {
  if (!/^[A-Za-z0-9-]{16,64}$/.test(csc)) throw new ErroFiscal("O CSC parece inválido (só letras, números e hífen).");
  const id = soDigitos(idToken);
  if (!id || id.length > 6) throw new ErroFiscal("Informe o ID do token (até 6 números).");
  const db = createServiceRoleClient();
  if (!(await lerEmpresa(db, lojaId))) throw new ErroFiscal("Salve os dados da empresa e o regime primeiro.");
  const { error } = await db.from("fiscal_empresas").update({ [`csc_${ambiente}`]: csc, [`id_token_${ambiente}`]: id.padStart(6, "0") }).eq("loja_id", lojaId);
  if (error) throw new ErroFiscal("Não foi possível salvar. Tente de novo.");
  await sincronizarEmpresa(lojaId);
  return "CSC salvo e enviado ao emissor.";
}

async function aplicar(db: Banco, lojaId: string, notaId: string, r: ResultadoNota, tipo: "emissao" | "consulta") {
  await db
    .from("notas_fiscais")
    .update({
      status: r.status,
      numero: r.numero,
      serie: r.serie,
      chave: r.chave,
      caminho_xml: r.caminhoXml,
      caminho_danfe: r.caminhoDanfe,
      motivo_rejeicao: r.erros.join(" | ") || null,
      ...(r.status === "cancelada" ? { cancelada_em: new Date().toISOString() } : {}),
    })
    .eq("id", notaId);
  // a hora da autorização é gravada uma vez só: é dela que contam os 30 minutos
  if (r.status === "autorizada") await db.from("notas_fiscais").update({ autorizada_em: new Date().toISOString() }).eq("id", notaId).is("autorizada_em", null);
  await db.from("notas_fiscais_eventos").insert({ loja_id: lojaId, nota_id: notaId, tipo, payload: r.bruto });
}

const registrarErro = (db: Banco, lojaId: string, notaId: string, mensagem: string) =>
  db.from("notas_fiscais_eventos").insert({ loja_id: lojaId, nota_id: notaId, tipo: "erro", payload: { mensagem } });

async function clienteDaLoja(db: Banco, lojaId: string, ambiente: Ambiente) {
  await exigirLiberada(db, lojaId);
  const empresa = await lerEmpresa(db, lojaId);
  const token: string | null = empresa?.[`token_${ambiente}`] ?? null;
  if (!token) throw new ErroFiscal("A empresa ainda não está cadastrada no emissor. Salve o cadastro em Fiscal.");
  return { empresa: empresa!, focus: criarClienteFocus({ token, ambiente }) };
}

export async function emitirNfce(lojaId: string, pedidoId: string, documento: string): Promise<string> {
  const db = createServiceRoleClient();
  const { data: loja } = await db.from("loja_fiscal").select("*").eq("loja_id", lojaId).maybeSingle();
  if (!loja?.habilita_nfce) throw new ErroFiscal("Marque NFC-e em Fiscal > Tipo de nota.");
  const ambiente = loja.ambiente as Ambiente;
  exigirAmbiente(ambiente);
  const { empresa, focus } = await clienteDaLoja(db, lojaId, ambiente);
  if (!empresa.certificado_validade || empresa.certificado_validade < hoje()) throw new ErroFiscal("Envie um certificado digital A1 válido em Fiscal.");

  const doc = soDigitos(documento);
  if (doc && doc.length !== 11 && doc.length !== 14) throw new ErroFiscal("CPF ou CNPJ do cliente incompleto.");

  const { data: pedido } = await db
    .from("pedidos")
    .select("id, status, origem, tipo_entrega, valor_total, pagamento_metodo, origem_dados, recebimento_pendente")
    .eq("id", pedidoId)
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (!pedido) throw new ErroFiscal("Pedido não encontrado.");
  if (pedido.origem !== "proprio" && pedido.origem !== "balcao") throw new ErroFiscal("Por enquanto a nota sai só para pedidos do TeiFood e do balcão.");
  if (pedido.tipo_entrega === "entrega") throw new ErroFiscal("A nota de pedido com entrega ainda não está disponível.");
  if (pedido.recebimento_pendente || !["recebido", "em_preparo", "finalizado", "retirado"].includes(pedido.status)) throw new ErroFiscal("Só pedido pago e não cancelado recebe nota.");

  const { data: linhas, error: erroItens } = await db
    .from("pedido_itens")
    .select("produto_id, quantidade, preco_no_momento, nome_produto_no_momento, tamanho_nome, opcoes")
    .eq("pedido_id", pedidoId);
  if (erroItens || !linhas) throw new ErroFiscal("Não foi possível ler os itens do pedido.");
  const ids = linhas.map((l) => l.produto_id).filter(Boolean);
  const { data: produtos } = await db
    .from("produtos")
    .select("id, ncm, cfop, unidade_comercial, origem_mercadoria, cst_csosn, pis_situacao, cofins_situacao, cest")
    .eq("loja_id", lojaId)
    .in("id", ids);

  const itens: ItemNota[] = linhas.map((l) => {
    const p = produtos?.find((x) => x.id === l.produto_id);
    const opcoes = ((l.opcoes ?? []) as { nome: string }[]).map((o) => o.nome);
    return {
      nome: [l.nome_produto_no_momento, l.tamanho_nome, ...opcoes].filter(Boolean).join(", "),
      quantidade: Number(l.quantidade),
      precoUnitario: Number(l.preco_no_momento),
      produto: p
        ? { id: p.id, ncm: p.ncm, cfop: p.cfop, origem: p.origem_mercadoria, situacaoTributaria: p.cst_csosn, unidade: p.unidade_comercial, pisSituacao: p.pis_situacao, cofinsSituacao: p.cofins_situacao, cest: p.cest }
        : null,
    };
  });
  const total = Number(pedido.valor_total);
  const divididos = (pedido.origem_dados as { pagamentos?: { forma: string; valor: number | string }[] } | null)?.pagamentos;
  const montado = montarPayloadNfce({
    cnpjEmitente: empresa.cnpj,
    agora: new Date(),
    itens,
    padrao: { cfop: loja.padrao_cfop, origem: loja.padrao_origem, situacaoTributaria: loja.padrao_situacao, unidade: loja.padrao_unidade, pisSituacao: loja.padrao_pis, cofinsSituacao: loja.padrao_cofins },
    pagamentos:
      pedido.origem === "balcao" && divididos?.length
        ? divididos.map((p) => ({ forma: p.forma, valor: Number(p.valor), maquininha: true }))
        : [{ forma: pedido.pagamento_metodo ?? "", valor: total, maquininha: /_entrega$/.test(pedido.pagamento_metodo ?? "") }],
    total,
    documentoConsumidor: doc || null,
  });
  if (!montado.ok) throw new ErroFiscal("Não deu para montar a nota:", montado.erros);

  const { count } = await db.from("notas_fiscais").select("id", { count: "exact", head: true }).eq("pedido_id", pedidoId);
  const referencia = `${pedidoId}-nfce-${(count ?? 0) + 1}`;
  // a linha 'pendente' entra ANTES da chamada: o índice de nota viva barra emissão dupla
  const { data: nota, error } = await db
    .from("notas_fiscais")
    .insert({ loja_id: lojaId, pedido_id: pedidoId, ambiente, referencia, total })
    .select("id")
    .single();
  if (error || !nota) throw new ErroFiscal("Este pedido já tem uma nota autorizada ou em andamento.");

  try {
    const r = await focus.emitir("nfce", referencia, montado.payload);
    await aplicar(db, lojaId, nota.id, r, "emissao");
    if (r.status === "rejeitada") throw new ErroFiscal("A nota foi rejeitada.", r.erros);
    return r.status === "autorizada" ? "Nota autorizada." : "Nota enviada. Use Atualizar para ver o resultado.";
  } catch (e) {
    if (e instanceof ErroFiscal) throw e;
    const mensagem = e instanceof ErroFocus ? e.message : "Falha de comunicação com o emissor.";
    await registrarErro(db, lojaId, nota.id, mensagem);
    // só 4xx é recusa certa; 5xx, tempo esgotado ou resposta estranha deixam pendente (a nota pode ter saído)
    if (e instanceof ErroFocus && e.status >= 400 && e.status < 500) {
      await db.from("notas_fiscais").update({ status: "rejeitada", motivo_rejeicao: e.message }).eq("id", nota.id);
      throw new ErroFiscal("O emissor recusou a nota.", [e.message]);
    }
    throw new ErroFiscal("Não deu para confirmar a emissão. Use Atualizar na nota para conferir.");
  }
}

async function lerNota(db: Banco, lojaId: string, notaId: string) {
  const { data } = await db.from("notas_fiscais").select("id, ambiente, referencia, status, autorizada_em, criado_em").eq("id", notaId).eq("loja_id", lojaId).maybeSingle();
  if (!data) throw new ErroFiscal("Nota não encontrada.");
  return data;
}

export async function atualizarNota(lojaId: string, notaId: string): Promise<string> {
  const db = createServiceRoleClient();
  const nota = await lerNota(db, lojaId, notaId);
  if (!["pendente", "processando", "autorizada"].includes(nota.status)) return "Nada a atualizar.";
  const { focus } = await clienteDaLoja(db, lojaId, nota.ambiente as Ambiente);
  try {
    await aplicar(db, lojaId, nota.id, await focus.consultar("nfce", nota.referencia), "consulta");
  } catch (e) {
    // 404 logo após enviar pode ser a emissão ainda a caminho: só libera depois de 5 minutos
    const velha = Date.now() - new Date(nota.criado_em).getTime() > 5 * 60_000;
    if (!(e instanceof ErroFocus && e.status === 404 && nota.status === "pendente" && velha)) {
      throw new ErroFiscal(e instanceof ErroFocus ? e.message : "Não foi possível consultar o emissor agora.");
    }
    await db.from("notas_fiscais").update({ status: "rejeitada", motivo_rejeicao: "A emissão não chegou ao emissor. Emita de novo." }).eq("id", nota.id);
  }
  return "Status atualizado.";
}

/** Dados da nota autorizada para imprimir o cupom na térmica. */
export async function dadosDoCupom(lojaId: string, notaId: string): Promise<DadosCupom> {
  const db = createServiceRoleClient();
  const nota = await lerNota(db, lojaId, notaId);
  if (nota.status !== "autorizada") throw new ErroFiscal("Só nota autorizada tem cupom.");
  const { focus } = await clienteDaLoja(db, lojaId, nota.ambiente as Ambiente);
  const corpo = await focus.consultarCompleta("nfce", nota.referencia).catch((e) => ({ falha: e instanceof Error ? e.message : "sem resposta" }));
  const cupom = lerCupom(corpo, nota.ambiente === "homologacao");
  if (!cupom) {
    // guarda o que o emissor mandou: sem isso não há como saber qual campo faltou
    await db.from("notas_fiscais_eventos").insert({ loja_id: lojaId, nota_id: nota.id, tipo: "erro", payload: { mensagem: "cupom incompleto", resposta: corpo } });
    throw new ErroFiscal("Não deu para montar o cupom. Use Abrir cupom.");
  }
  return cupom;
}

export async function cancelarNota(lojaId: string, notaId: string, justificativa: string): Promise<string> {
  const j = justificativa.trim();
  if (j.length < 15 || j.length > 255) throw new ErroFiscal("A justificativa precisa ter de 15 a 255 letras.");
  const db = createServiceRoleClient();
  const nota = await lerNota(db, lojaId, notaId);
  const permissao = podeCancelar("nfce", nota.status, nota.autorizada_em, new Date());
  if (!permissao.pode) throw new ErroFiscal(permissao.motivo ?? "Esta nota não pode ser cancelada.");
  const { focus } = await clienteDaLoja(db, lojaId, nota.ambiente as Ambiente);
  try {
    const r = await focus.cancelar("nfce", nota.referencia, j);
    if (!r.cancelado) throw new ErroFiscal(`O cancelamento não foi concluído. ${r.mensagem ?? ""}`);
    await db.from("notas_fiscais").update({ status: "cancelada", cancelada_em: new Date().toISOString() }).eq("id", nota.id);
    await db.from("notas_fiscais_eventos").insert({ loja_id: lojaId, nota_id: nota.id, tipo: "cancelamento", payload: { justificativa: j, resposta: r.bruto } });
    return "Nota cancelada.";
  } catch (e) {
    if (e instanceof ErroFiscal) throw e;
    if (e instanceof ErroFocus) throw new ErroFiscal(e.message);
    // sem resposta: o cancelamento pode ter acontecido, então pergunta ao emissor
    const r = await focus.consultar("nfce", nota.referencia).catch(() => null);
    if (r) await aplicar(db, lojaId, nota.id, r, "consulta");
    if (r?.status === "cancelada") return "Nota cancelada.";
    throw new ErroFiscal("Sem resposta do emissor. Use Atualizar na nota para conferir o cancelamento.");
  }
}
