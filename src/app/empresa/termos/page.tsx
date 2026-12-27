import type { Metadata } from "next";
import Link from "next/link";
import { Contato, EMPRESA, PaginaEmpresa, Secao } from "../_conteudo";

export const metadata: Metadata = { title: "Termos de Uso — Leandro Borges Tecnologia" };

export default function Termos() {
  return (
    <PaginaEmpresa titulo="Termos de Uso" atualizado="27 de dezembro de 2026">
      <Secao titulo="1. O serviço">
        <p>{EMPRESA.nome}, CNPJ {EMPRESA.cnpj}, oferece os sistemas TeiFood, DepoX e Pulso para negócios.</p>
      </Secao>
      <Secao titulo="2. Responsabilidades de quem usa">
        <p>
          Manter a senha em segredo, cadastrar informações verdadeiras, respeitar a lei e as políticas do WhatsApp, do Facebook e do Instagram,
          e só enviar mensagens a quem aceitou recebê-las. O preço, o produto e a entrega são de responsabilidade do negócio.
        </p>
      </Secao>
      <Secao titulo="3. Anúncios">
        <p>
          O gasto com anúncios é cobrado pela Meta na conta do próprio negócio, no valor que ele confirmar. Não garantimos resultado de campanha.
        </p>
      </Secao>
      <Secao titulo="4. Disponibilidade e encerramento">
        <p>
          Podemos atualizar o serviço e suspender contas que descumpram estes termos. O negócio pode encerrar o uso quando quiser. Serviços de
          terceiros podem ficar indisponíveis sem que isso dependa de nós.
        </p>
      </Secao>
      <Secao titulo="5. Privacidade e contato">
        <p>
          Os dados são tratados conforme a <Link href="/empresa/privacidade" className="font-semibold underline">Política de Privacidade</Link>.
          Fale com a gente por <Contato />.
        </p>
      </Secao>
    </PaginaEmpresa>
  );
}
