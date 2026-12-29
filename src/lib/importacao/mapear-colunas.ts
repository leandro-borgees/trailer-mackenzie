// Mapeia colunas de um CSV de importação (clientes/histórico) por IA, quando o cabeçalho do
// arquivo não bate com nenhum dos nomes aceitos. Olha o NOME da coluna e também os DADOS (as
// primeiras linhas), pra reconhecer, por exemplo, uma coluna "Fone" com números de celular, ou
// "Vlr" com valores em reais, mesmo com um cabeçalho nunca visto. Só servidor (usa a chave da
// OpenAI). Reaproveita o padrão de chamada de src/lib/assistente/agente.ts.

export interface ColunaEsperada {
  chave: string;
  descricao: string;
  obrigatoria?: boolean;
}

export interface MapeamentoColunas {
  /** chave lógica -> índice da coluna no arquivo (0-based), ou null se não achou. */
  mapa: Record<string, number | null>;
  /** avisos em português, 1 por coluna obrigatória não encontrada, dizendo como o cabeçalho deveria ser. */
  avisos: string[];
}

function montarInstrucoes(colunas: ColunaEsperada[]): string {
  const lista = colunas.map((c) => `- "${c.chave}"${c.obrigatoria ? " (OBRIGATÓRIA)" : ""}: ${c.descricao}`).join("\n");
  return `Você recebe o cabeçalho e algumas linhas de exemplo de um arquivo CSV que alguém está importando pra um sistema de pedidos, com um
cabeçalho que pode estar em outro idioma, abreviado ou sem nenhuma relação óbvia com o nome esperado. Sua tarefa é achar, pelo NOME da coluna
e também pelos DADOS de exemplo (o formato dos valores: nome de pessoa, telefone, data, dinheiro, texto livre etc.), qual coluna do arquivo
corresponde a cada uma destas colunas lógicas que o sistema espera:
${lista}

Responda SÓ com um JSON válido (sem markdown, sem comentário), no formato:
{"mapa": {"<chave>": <índice da coluna, começando em 0> ou null, ...}, "avisos": ["<frase curta em português, só para coluna OBRIGATÓRIA que você não conseguiu achar, dizendo como renomear a coluna do arquivo ou que falta essa informação>", ...]}

Regras: cada coluna do arquivo só pode ser usada para UMA chave lógica (nunca repita o mesmo índice em duas chaves, exceto quando fizer
sentido real, como duas colunas descrevendo a mesma coisa). Se não tiver certeza nenhuma pra uma chave, devolva null nela. Nunca invente
índice fora do número de colunas do cabeçalho recebido.`;
}

async function chamarModeloJSON(instrucoes: string, usuario: string): Promise<string> {
  const r = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.ASSISTENTE_MODELO || "gpt-6.2-sol",
      store: false,
      reasoning: { effort: "low" },
      max_output_tokens: 1500,
      instructions: instrucoes,
      input: [{ role: "user", content: usuario }],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const resposta = (await r.json()) as { output?: { type?: string; content?: { type: string; text?: string }[] }[] };
  return (resposta.output ?? [])
    .filter((i) => i.type === "message")
    .flatMap((i) => i.content ?? [])
    .flatMap((c) => (c.type === "output_text" && c.text ? [c.text] : []))
    .join("")
    .trim();
}

/** `cabecalho` e `amostras` são as linhas CRUAS do CSV (já separadas por coluna, sem o parsing de
 * nome de chave): a 1ª linha do arquivo e até ~6 linhas de dados seguintes, pra dar contexto real. */
export async function mapearColunasComIA(cabecalho: string[], amostras: string[][], colunas: ColunaEsperada[]): Promise<MapeamentoColunas> {
  const instrucoes = montarInstrucoes(colunas);
  const usuario = JSON.stringify({ cabecalho, amostras: amostras.slice(0, 6) });
  const texto = await chamarModeloJSON(instrucoes, usuario);
  let bruto: { mapa?: Record<string, unknown>; avisos?: unknown };
  try {
    bruto = JSON.parse(texto.replace(/^```(?:json)?|```$/g, "").trim());
  } catch {
    throw new Error("Resposta da IA não é um JSON válido.");
  }
  const mapa: Record<string, number | null> = {};
  for (const c of colunas) {
    const v = bruto.mapa?.[c.chave];
    mapa[c.chave] = typeof v === "number" && Number.isInteger(v) && v >= 0 && v < cabecalho.length ? v : null;
  }
  const avisos = Array.isArray(bruto.avisos) ? bruto.avisos.filter((a): a is string => typeof a === "string").slice(0, 10) : [];
  return { mapa, avisos };
}
