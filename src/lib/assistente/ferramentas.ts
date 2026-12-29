// Ferramentas que o modelo enxerga. Nenhuma recebe loja_id: a loja vem do servidor, no `ctx`.
import { ErroAcao, consultarLoja, executarDireta, preparar, type Ctx } from "./acoes";
import { assinarAcao } from "./token";

type Schema = Record<string, unknown>;
const obj = (properties: Schema, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const str = (description?: string) => ({ type: "string", ...(description ? { description } : {}) });
const num = (description?: string) => ({ type: "number", ...(description ? { description } : {}) });
const bool = { type: "boolean" };

const DIRETAS = new Set(["definir_disponibilidade", "definir_loja_aberta", "definir_tempo_preparo", "criar_rascunho_campanha", "registrar_entrada_estoque"]);

export const ferramentas: { name: string; description: string; parameters: object }[] = [
  {
    name: "consultar_loja",
    description: "Lê o estado atual da loja: produtos (com id, preço, tamanhos, situação), promoções, horário, se está aberta, tempo de preparo e entrega. Use antes de qualquer mudança, pra pegar os ids e os valores de agora.",
    parameters: obj({}),
  },
  {
    name: "definir_disponibilidade",
    description: "Pausa (disponivel=false) ou volta a vender (disponivel=true) um produto. Executa na hora.",
    parameters: obj({ produto_id: str(), disponivel: bool }, ["produto_id", "disponivel"]),
  },
  {
    name: "definir_loja_aberta",
    description: "Abre ou fecha a loja pra pedidos (a chave manual). Abrir executa na hora; fechar mostra um cartão pra confirmar.",
    parameters: obj({ aberto: bool }, ["aberto"]),
  },
  {
    name: "definir_tempo_preparo",
    description: "Muda o tempo médio de preparo, em minutos. Executa na hora.",
    parameters: obj({ minutos: num() }, ["minutos"]),
  },
  {
    name: "criar_rascunho_campanha",
    description: "Cria uma campanha de marketing em rascunho. Nada é enviado aos clientes; o lojista revisa e envia pela tela Marketing.",
    parameters: obj(
      {
        nome: str(),
        tipo: { type: "string", enum: ["promocao", "recuperacao", "novidade", "relacionamento"] },
        publico_alvo: { type: "string", enum: ["todos", "inativos_30_dias", "recorrentes", "aniversariantes"] },
        mensagem: str("Texto que o cliente vai receber."),
      },
      ["nome", "tipo", "publico_alvo", "mensagem"],
    ),
  },
  {
    name: "criar_produto",
    description: "Propõe um produto novo de preço único. NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj({ nome: str(), categoria: str(), preco: num("Em reais, ex.: 28.5"), descricao: str() }, ["nome", "categoria", "preco"]),
  },
  {
    name: "editar_produto",
    description: "Propõe mudar nome, categoria, descrição ou preço de um produto. Mande só o que muda. Produto com tamanhos: o preço vai em `tamanhos`, um item por tamanho alterado. NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj(
      {
        produto_id: str(),
        nome: str(),
        categoria: str(),
        descricao: str(),
        preco: num("Em reais. Só pra produto sem tamanhos."),
        tamanhos: { type: "array", items: obj({ tamanho_id: str(), preco: num() }, ["tamanho_id", "preco"]) },
      },
      ["produto_id"],
    ),
  },
  {
    name: "registrar_entrada_estoque",
    description: "Registra que chegou mercadoria de um produto com estoque ligado (soma ao saldo). Se o produto não tem estoque ligado, diga pro lojista ligar em Estoque antes. Executa na hora.",
    parameters: obj({ produto_id: str(), quantidade: num(), motivo: str("Opcional, ex.: nota fiscal ou fornecedor.") }, ["produto_id", "quantidade"]),
  },
  {
    name: "duplicar_produto",
    description: "Duplica um produto já existente (preço/tamanhos, descrição e complementos) como um novo produto \"<nome> (cópia)\", pra reaproveitar o que já foi cadastrado. Não copia o vínculo com o iFood. NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj({ produto_id: str() }, ["produto_id"]),
  },
  {
    name: "salvar_promocao",
    description: "Propõe criar uma promoção (sem promocao_id) ou alterar, ligar ou desligar uma existente (com promocao_id, mandando só o que muda). NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj({
      promocao_id: str(),
      nome: str(),
      percentual: num("Desconto em %, de 1 a 90."),
      escopo: { type: "string", enum: ["produto", "categoria"] },
      produto_id: str(),
      categoria: str(),
      inicio: str("Data e hora ISO 8601 com fuso, ex.: 2026-12-20T18:00:00-03:00. String vazia = começa já."),
      fim: str("Data e hora ISO 8601 com fuso. String vazia = sem data pra acabar."),
      ativa: bool,
    }),
  },
  {
    name: "alterar_horario",
    description: "Propõe mudar o horário de funcionamento. Mande só os dias que mudam (dia: 0 = domingo … 6 = sábado; horas em HH:MM). NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj({
      dias: { type: "array", items: obj({ dia: num(), ativo: bool, abre: str(), fecha: str() }, ["dia"]) },
      abertura_automatica: { type: "boolean", description: "Se a loja abre e fecha sozinha pelo horário." },
    }),
  },
  {
    name: "alterar_entrega",
    description: "Propõe mudar a entrega: ligar/desligar, taxas por distância, raio, pedido mínimo, minutos a mais no prazo. `faixas`, quando enviado, é a tabela COMPLETA (substitui a atual). NÃO grava: mostra um cartão pro lojista tocar em Confirmar.",
    parameters: obj({
      ativa: bool,
      faixas: { type: "array", items: obj({ ate_km: num(), taxa: num() }, ["ate_km", "taxa"]) },
      raio_max_km: num("0 = sem limite."),
      pedido_minimo: num(),
      minutos_a_mais: num(),
    }),
  },
];

export interface Proposta {
  token: string;
  titulo: string;
  linhas: string[];
}

export interface Saida {
  /** o que já foi gravado neste turno, escrito pelo servidor */
  feitos: string[];
  /** cartões esperando o Confirmar */
  propostas: Proposta[];
}

/** Roda uma chamada do modelo e devolve o que ele lê de volta. O que o lojista vê sai de `saida`. */
export async function rodarFerramenta(
  ctx: Ctx & { userId: string },
  saida: Saida,
  nome: string,
  input: unknown,
): Promise<{ conteudo: string; erro: boolean }> {
  const params = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  try {
    if (nome === "consultar_loja") return { conteudo: JSON.stringify(await consultarLoja(ctx)), erro: false };
    // fechar a loja para os pedidos: passa pelo cartão de confirmação
    if (DIRETAS.has(nome) && !(nome === "definir_loja_aberta" && params.aberto === false)) {
      const feito = await executarDireta(ctx, nome, params);
      saida.feitos.push(feito);
      return { conteudo: feito, erro: false };
    }
    const p = await preparar(ctx, nome, params);
    saida.propostas.push({
      token: assinarAcao({ userId: ctx.userId, lojaId: ctx.lojaId, tipo: nome, params, antes: p.antes }),
      titulo: p.titulo,
      linhas: p.linhas,
    });
    return {
      conteudo: "Cartão mostrado ao lojista com o antes e o depois. Ainda NÃO foi gravado: só grava se ele tocar em Confirmar. Não diga que está feito.",
      erro: false,
    };
  } catch (e) {
    if (e instanceof ErroAcao) return { conteudo: e.message, erro: true };
    console.error(`[assistente] ferramenta ${nome} falhou`, e);
    return { conteudo: "Falha interna ao executar. Nada garante que foi feito; peça pro lojista conferir no painel.", erro: true };
  }
}
