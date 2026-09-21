/** Wordmark genérico das telas de login/cadastro/capa — mostra o nome da
 * loja (sem logo/imagem, ver decisão de escopo da Fase 2 de branding). */
export function LojaHero({ nome }: { nome: string }) {
  return (
    <h1 className="font-rustic text-center leading-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.3)]">
      <span className="block text-[1.8rem] break-words">{nome}</span>
    </h1>
  );
}
