// Configuração de impressão DESTE aparelho (a impressora é do aparelho, então
// fica no localStorage, por loja — não vai pro banco). A chave da impressão
// automática é a mesma usada pela tela de Pedidos Novos.
export interface ConfigImpressao {
  largura: 58 | 80;
  copias: 1 | 2 | 3;
  mostrarPrevisao: boolean;
  mostrarTelefone: boolean;
  /** true: complemento ("+ bacon") sai em negrito e do mesmo tamanho do item, não miúdo — a cozinha não pode deixar passar */
  complementosDestacados: boolean;
  /** "grande": tudo na comanda sai no dobro do tamanho (letra bem maior, pra ler de longe) — some impressoras
   * cortam a linha se as colunas não baixarem junto (ver `colunas`). */
  tamanhoFonte: "normal" | "grande";
  /** Quantas colunas (caracteres) cabem numa linha do papel. null = automático pela largura
   * (`colunasPorLargura`); número = o lojista ajustou na mão (ex.: impressora não padrão, ou
   * compensar o tamanho de fonte "grande", que ocupa o dobro do espaço por caractere). */
  colunas: number | null;
}

export const CONFIG_PADRAO: ConfigImpressao = {
  largura: 80,
  copias: 1,
  mostrarPrevisao: false,
  mostrarTelefone: false,
  complementosDestacados: true,
  tamanhoFonte: "normal",
  colunas: 38,
};

const chaveConfig = (slug: string) => `trailler:impressao:${slug}`;
export const chaveAutoImprimir = (slug: string) => `trailler:autoimprimir:${slug}`;
const chaveImpressoraQz = (slug: string) => `trailler:impressora-qz:${slug}`;
// Migração única (31/12/2026): "Mostrar previsão de retirada" passou a vir desligada por padrão,
// inclusive nos aparelhos que já tinham essa opção ligada de antes — na primeira leitura depois
// dessa mudança, ignora o valor salvo e desliga uma vez só; depois disso o lojista liga de novo à
// vontade (a marca abaixo evita desligar de novo a cada leitura).
const chaveMigracaoPrevisaoOff = (slug: string) => `trailler:impressao:migrou-previsao-off:${slug}`;
// Migração única (31/12/2026): "Colunas" passou a vir sempre em 38 por padrão (antes era automático
// pela largura, 48 no papel de 80mm) — pedido do dono pra letra sair maior sem precisar mexer em
// "Tamanho da fonte". Mesma marca do item acima, mas própria (não reaproveita a mesma chave): só
// força uma vez, mesmo em aparelho que já tinha ajustado "Colunas" na mão antes; depois disso o
// lojista muda à vontade.
const chaveMigracaoColunas38 = (slug: string) => `trailler:impressao:migrou-colunas-38:${slug}`;

export function lerConfigImpressao(slug: string): ConfigImpressao {
  try {
    const bruto = localStorage.getItem(chaveConfig(slug));
    const c = bruto ? (JSON.parse(bruto) as Partial<ConfigImpressao>) : {};
    let mostrarPrevisao = c.mostrarPrevisao ?? CONFIG_PADRAO.mostrarPrevisao;
    try {
      const chaveMig = chaveMigracaoPrevisaoOff(slug);
      if (!localStorage.getItem(chaveMig)) {
        mostrarPrevisao = false;
        localStorage.setItem(chaveMig, "1");
      }
    } catch {
      // sem localStorage: segue com o valor computado acima, sem marcar a migração.
    }
    let colunas =
      typeof c.colunas === "number" && Number.isInteger(c.colunas) && c.colunas >= 20 && c.colunas <= 64 ? c.colunas : null;
    try {
      const chaveMig = chaveMigracaoColunas38(slug);
      if (!localStorage.getItem(chaveMig)) {
        colunas = 38;
        localStorage.setItem(chaveMig, "1");
      }
    } catch {
      // sem localStorage: segue com o valor computado acima, sem marcar a migração.
    }
    return {
      largura: c.largura === 58 ? 58 : 80,
      copias: c.copias === 2 || c.copias === 3 ? c.copias : 1,
      mostrarPrevisao,
      mostrarTelefone: c.mostrarTelefone ?? CONFIG_PADRAO.mostrarTelefone,
      complementosDestacados: c.complementosDestacados ?? CONFIG_PADRAO.complementosDestacados,
      tamanhoFonte: c.tamanhoFonte === "grande" ? "grande" : "normal",
      colunas,
    };
  } catch {
    return CONFIG_PADRAO;
  }
}

// nome da impressora escolhida via QZ Tray — é do aparelho, não da loja no
// banco (o mesmo tablet às vezes serve mais de uma loja num condomínio).
export function lerImpressoraQz(slug: string): string {
  try {
    return localStorage.getItem(chaveImpressoraQz(slug)) ?? "";
  } catch {
    return "";
  }
}

export function salvarImpressoraQz(slug: string, nome: string): void {
  try {
    localStorage.setItem(chaveImpressoraQz(slug), nome);
  } catch {
    // sem localStorage: escolhe de novo na próxima vez
  }
}

export function salvarConfigImpressao(slug: string, config: ConfigImpressao): void {
  try {
    localStorage.setItem(chaveConfig(slug), JSON.stringify(config));
  } catch {
    // sem localStorage: a config vale só até recarregar a página.
  }
}

/** Slug da loja pela URL (/l/<slug>/...), pra ler config/impressora de qualquer tela sem passar o slug. */
export function slugAtual(): string | null {
  return window.location.pathname.match(/^\/l\/([^/]+)/)?.[1] ?? null;
}

export function lerConfigImpressaoAtual(): ConfigImpressao {
  const slug = slugAtual();
  return slug ? lerConfigImpressao(slug) : CONFIG_PADRAO;
}
