import type { Metadata } from "next";
import Link from "next/link";
import { Contato, EMPRESA, lista, PaginaEmpresa, Secao } from "../_conteudo";

export const metadata: Metadata = { title: "Política de Privacidade — Leandro Borges Tecnologia" };

export default function Privacidade() {
  return (
    <PaginaEmpresa titulo="Política de Privacidade" atualizado="27 de dezembro de 2026">
      <Secao titulo="1. Quem somos">
        <p>
          {EMPRESA.nome}, CNPJ {EMPRESA.cnpj}, desenvolve e opera os sistemas TeiFood, DepoX e Pulso e o aplicativo de mesmo nome na Meta,
          usado por eles. Esta política vale para todos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).
        </p>
        <p>
          Sobre os dados de quem contrata um sistema (lojistas e equipes), somos o controlador. Sobre os dados dos clientes de cada negócio,
          o negócio é o controlador e nós tratamos os dados em nome dele.
        </p>
      </Secao>
      <Secao titulo="2. Dados que coletamos">
        <ul className={lista}>
          <li>Cadastro: nome, e-mail, telefone, senha protegida, CPF ou CNPJ e endereço, quando o serviço exige.</li>
          <li>Uso do sistema: produtos, serviços, pedidos, agendamentos, entregas e histórico de compras.</li>
          <li>Localização do entregador, somente durante a entrega que ele está fazendo.</li>
          <li>Pagamento: feito pelos provedores de pagamento. Não guardamos número de cartão.</li>
        </ul>
      </Secao>
      <Secao titulo="3. WhatsApp">
        <p>
          Quando um negócio conecta o número dele, recebemos o identificador do número e as mensagens trocadas com os clientes (texto, áudio,
          imagem e horário), para responder, consultar produtos e horários e registrar pedidos ou agendamentos. Não vendemos esse conteúdo nem
          o usamos para anunciar outros negócios.
        </p>
      </Secao>
      <Secao titulo="4. Facebook, Instagram e anúncios">
        <p>
          Quando um negócio conecta a própria conta da Meta, acessamos, com a autorização dele: as contas de anúncios e Páginas escolhidas, os
          nomes e identificadores delas, as configurações das campanhas e os relatórios de gasto e resultado. Usamos esses dados só para criar,
          mostrar e acompanhar os anúncios do próprio negócio. Nenhuma campanha é ativada sem a confirmação dele e do valor a gastar.
        </p>
        <p>Não vendemos esses dados e não os misturamos entre negócios diferentes.</p>
      </Secao>
      <Secao titulo="5. Com quem compartilhamos">
        <p>Só com quem é necessário para o serviço funcionar, conforme o que cada negócio usa:</p>
        <ul className={lista}>
          <li>Meta (WhatsApp, Facebook e Instagram).</li>
          <li>OpenAI, que processa mensagens, áudios e textos para gerar as respostas dos assistentes.</li>
          <li>Mercado Pago, PagBank e Woovi, para pagamentos.</li>
          <li>Focus NFe, para nota fiscal.</li>
          <li>iFood e 99Food, quando o negócio liga essa integração.</li>
          <li>Supabase e Vercel, para banco de dados e hospedagem, e serviços de mapa para calcular entregas.</li>
        </ul>
        <p>Alguns desses fornecedores guardam dados fora do Brasil. Não vendemos dados pessoais.</p>
      </Secao>
      <Secao titulo="6. Segurança e prazo">
        <p>
          Usamos conexão criptografada, acesso por permissão e separação dos dados de cada negócio. Os tokens de integração ficam em área
          restrita. Guardamos os dados enquanto a conta estiver ativa ou pelo prazo exigido por lei.
        </p>
      </Secao>
      <Secao titulo="7. Seus direitos">
        <p>
          Você pode pedir confirmação, acesso, correção, portabilidade e exclusão dos seus dados. Veja{" "}
          <Link href="/empresa/exclusao-de-dados" className="font-semibold underline">como excluir</Link>.
        </p>
      </Secao>
      <Secao titulo="8. Contato">
        <p>Fale com a gente por <Contato />.</p>
      </Secao>
    </PaginaEmpresa>
  );
}
