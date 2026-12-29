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
}

export const CONFIG_PADRAO: ConfigImpressao = {
  largura: 80,
  copias: 1,
  mostrarPrevisao: true,
  mostrarTelefone: false,
  complementosDestacados: true,
};

const chaveConfig = (slug: string) => `trailler:impressao:${slug}`;
export const chaveAutoImprimir = (slug: string) => `trailler:autoimprimir:${slug}`;
const chaveImpressoraQz = (slug: string) => `trailler:impressora-qz:${slug}`;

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
      complementosDestacados: c.complementosDestacados ?? CONFIG_PADRAO.complementosDestacados,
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
