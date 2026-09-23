import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { LandingPage } from "@/components/marketing/LandingPage";

const LOJA_DEMO_SLUG = process.env.NEXT_PUBLIC_LOJA_PADRAO_SLUG ?? "trailer-do-erivan";

// Usa duas fotos reais de produtos da loja-demo no mockup do celular; se a
// loja não existir ou não tiver foto, a landing renderiza sem imagem.
export default async function MesaViva() {
  let fotos: string[] = [];
  let nomeLoja = "Trailer do Erivan";
  try {
    const loja = await getLojaPorSlug(LOJA_DEMO_SLUG);
    if (loja) {
      nomeLoja = loja.nome;
      const produtos = await getProdutos(loja.id);
      fotos = produtos.filter((p) => p.imagem_url && p.disponivel_hoje).map((p) => p.imagem_url as string);
    }
  } catch {
    // landing precisa abrir mesmo se o banco estiver fora do ar
  }
  return <LandingPage nomeLoja={nomeLoja} fotoPrincipal={fotos[0] ?? null} fotoSecundaria={fotos[1] ?? null} />;
}
