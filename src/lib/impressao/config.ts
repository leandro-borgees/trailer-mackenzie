// Configuração de impressão DESTE aparelho (a impressora é do aparelho, então
// fica no localStorage, por loja — não vai pro banco). A chave da impressão
// automática é a mesma usada pela tela de Pedidos Novos.
export interface ConfigImpressao {
  largura: 58 | 80;
  copias: 1 | 2 | 3;
  mostrarPrevisao: boolean;
  mostrarTelefone: boolean;
  rodape: string;
}

export const CONFIG_PADRAO: ConfigImpressao = {
  largura: 80,
  copias: 1,
  mostrarPrevisao: true,
  mostrarTelefone: false,
  rodape: "Retirada no balcão",
};

const chaveConfig = (slug: string) => `trailler:impressao:${slug}`;
export const chaveAutoImprimir = (slug: string) => `trailler:autoimprimir:${slug}`;

export function lerConfigImpressao(slug: string): ConfigImpressao {
  try {
    const bruto = localStorage.getItem(chaveConfig(slug));
    if (!bruto) return CONFIG_PADRAO;
    const c = JSON.parse(bruto) as Partial<ConfigImpressao>;
    return {
      largura: c.largura === 58 ? 58 : 80,
      copias: c.copias === 2 || c.copias === 3 ? c.copias : 1,
      mostrarPrevisao: c.mostrarPrevisao ?? CONFIG_PADRAO.mostrarPrevisao,
      mostrarTelefone: c.mostrarTelefone ?? CONFIG_PADRAO.mostrarTelefone,
      rodape: typeof c.rodape === "string" ? c.rodape.slice(0, 80) : CONFIG_PADRAO.rodape,
    };
  } catch {
    return CONFIG_PADRAO;
  }
}

export function salvarConfigImpressao(slug: string, config: ConfigImpressao): void {
  try {
    localStorage.setItem(chaveConfig(slug), JSON.stringify(config));
  } catch {
    // sem localStorage: a config vale só até recarregar a página.
  }
}

/** Slug da loja pela URL (/l/<slug>/...), pra imprimir de qualquer tela sem passar a config. */
export function lerConfigImpressaoAtual(): ConfigImpressao {
  const slug = window.location.pathname.match(/^\/l\/([^/]+)/)?.[1];
  return slug ? lerConfigImpressao(slug) : CONFIG_PADRAO;
}
