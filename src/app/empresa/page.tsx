import type { Metadata } from "next";
import { Contato, lista, PaginaEmpresa, Secao } from "./_conteudo";

export const metadata: Metadata = { title: "Leandro Borges Tecnologia", description: "Sistemas de gestão, pedidos e atendimento para pequenos negócios." };

export default function Empresa() {
  return (
    <PaginaEmpresa titulo="Sistemas para pequenos negócios">
      <Secao titulo="Nossos sistemas">
        <ul className={lista}>
          <li><strong>TeiFood</strong>: pedidos, entrega e atendimento para restaurantes e lanchonetes.</li>
          <li><strong>DepoX</strong>: gestão e vendas para depósitos de material de construção.</li>
          <li><strong>Pulso</strong>: agendamento e gestão para salões e estúdios.</li>
        </ul>
      </Secao>
      <Secao titulo="Contato">
        <p>Fale com a gente por <Contato />.</p>
      </Secao>
    </PaginaEmpresa>
  );
}
