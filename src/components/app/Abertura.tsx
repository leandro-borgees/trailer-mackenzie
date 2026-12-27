/** Abertura do app instalado: a comanda entra, o nome sai de dentro dela e o fundo se recolhe num
 * círculo. Vem pronta no HTML (só CSS) pra não piscar a tela antes, e toca uma vez por sessão. */
export function Abertura() {
  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `try{if(sessionStorage.getItem("mv-abriu"))document.documentElement.classList.add("mv-ja-abriu");sessionStorage.setItem("mv-abriu","1")}catch(e){}`,
        }}
      />
      <div aria-hidden className="mv-abertura">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local pequena */}
        <img src="/marca/marca.webp" alt="" className="mv-abertura-simbolo" />
        <span className="mv-abertura-nome">
          <span>TeiFood</span>
        </span>
      </div>
    </>
  );
}
