# Primeira nota fiscal (NFC-e) em ambiente de teste

Loja: `loja-teste`. Nada aqui tem valor fiscal. Estado conferido em 26/12/2026: cadastro fiscal vazio e nenhum
produto com NCM.

## Separar antes
1. Conta no Focus NFe e o **token principal**.
2. Certificado digital **A1** (arquivo .pfx ou .p12) e a senha, do mesmo CNPJ.
3. **CSC de homologação** e o ID dele (site da Secretaria da Fazenda do estado).
4. Com o contador: inscrição estadual, regime, NCM, CFOP, origem, CST/CSOSN e PIS/COFINS.

Token, senha e CSC nunca vão no chat.

## Passos
1. Vercel > Settings > Environment Variables: criar `FOCUS_NFE_TOKEN_PRINCIPAL` e publicar de novo (redeploy).
   Não criar `FISCAL_PRODUCAO`.
2. Gestão > Fiscal > **Dados da empresa**: razão social, CNPJ, inscrição estadual, regime e endereço. Em Tipo de
   nota, marcar **NFC-e**. Ambiente: **Homologação**. Cadastro, regime e tipo de nota têm cada um o seu botão de salvar.
3. Fiscal: enviar o certificado e salvar o CSC (ambiente Teste).
4. Fiscal > **Impostos dos produtos**: salvar o padrão da loja (CFOP, origem, CST/CSOSN, unidade) e buscar **um**
   produto para preencher o NCM. Os valores são os do contador (um exemplo comum para teste: CFOP 5102, origem 0,
   unidade UN; CSOSN 102 só se a empresa for do Simples Nacional).
5. Caixa: abrir o caixa, vender **esse** produto em dinheiro e tocar em **Emitir NFC-e**.
6. Se aparecer "Atualizar nota", tocar até autorizar. **Nunca** emitir de novo por cima.
7. **Imprimir cupom fiscal** e **Abrir cupom**. Comparar os dois: itens, total, chave, protocolo, QR Code.
8. Repetir com Pix, para conferir a forma de pagamento.
9. Fiscal: cancelar a nota de teste (até 30 minutos, motivo com 15 letras ou mais).

## Se algo falhar
Copiar a mensagem da tela (ela traz o motivo do Focus/SEFAZ). Para o suporte técnico, o retorno bruto fica na
tabela `notas_fiscais_eventos`.

## O que ainda não foi confirmado
- Pix vai como forma 99 "Outros" com descrição (`descricao_pagamento`); a documentação lida não lista esse campo
  nem o código 17. Se a SEFAZ rejeitar o Pix, ajustar em `src/lib/fiscal/nfce.ts`.
- PIS, COFINS e CEST por item não estão no esquema do endpoint lido.
- Cupom impresso: campos obrigatórios não conferidos no manual (falta a linha de tributos aproximados, Lei
  12.741). Resolver antes de ligar `FISCAL_PRODUCAO`.
- Impressora física e QZ Tray.
- Só pedidos de retirada e de balcão; entrega fica para depois.
