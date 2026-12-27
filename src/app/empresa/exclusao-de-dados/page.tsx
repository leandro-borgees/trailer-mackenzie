import type { Metadata } from "next";
import { Contato, lista, PaginaEmpresa, Secao } from "../_conteudo";

export const metadata: Metadata = { title: "Exclusão de dados — Leandro Borges Tecnologia" };

export default function Exclusao() {
  return (
    <PaginaEmpresa titulo="Exclusão de dados" atualizado="27 de dezembro de 2026">
      <Secao titulo="Como pedir">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Envie o pedido por <Contato />.</li>
          <li>Diga o sistema (TeiFood, DepoX ou Pulso), o negócio e o telefone ou e-mail usado.</li>
          <li>Confirmamos que é você e respondemos em até 15 dias.</li>
        </ol>
      </Secao>
      <Secao titulo="Conta da Meta conectada">
        <ul className={lista}>
          <li>No sistema, desconecte o WhatsApp ou a conta de anúncios.</li>
          <li>Ou remova o aplicativo no Facebook, em Configurações, na parte de integrações comerciais.</li>
          <li>Para apagar também o que já foi guardado, envie o pedido acima.</li>
        </ul>
      </Secao>
      <Secao titulo="O que pode ficar">
        <p>Registros que a lei manda guardar, como notas fiscais e dados de pagamento, são mantidos pelo prazo legal.</p>
      </Secao>
    </PaginaEmpresa>
  );
}
