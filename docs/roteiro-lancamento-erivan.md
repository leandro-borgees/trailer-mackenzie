# Roteiro de lançamento — Trailer do Erivan (item 4 do plano)

Loja: `https://trailer-mackenzie.vercel.app/l/trailer-do-erivan`
Só fazer pedido real com valor baixo (R$ 1 a 2) e com o OK do dono do projeto. Ninguém manda senha/token no chat.

## Antes de começar (eu faço)
- [ ] Publicar os commits locais (taxa do gateway + saúde do sistema) — só quando o dono mandar "publica".
- [ ] (Opcional) criar `ALERTA_WEBHOOK_URL` na Vercel pra receber aviso de falha no celular.
- [ ] Ter um produto barato (R$ 1 a 2) ativo no cardápio, ou criar um "Teste" e desativar depois.

## Passo 1 — Dados da loja (dono do food truck, celular ou PC)
Gestão > Configurações:
- [ ] Telefone, endereço de retirada (CEP preenche sozinho) e horário semanal
- [ ] Loja aberta (chave ligada)

## Passo 2 — Pix real
1. No celular, abrir a loja, escolher o produto barato, ir ao pagamento, pagar com Pix.
2. Conferir, nesta ordem:
- [ ] Pedido aparece em Pedidos (admin) sozinho, em "Em preparo"
- [ ] Tocou o alerta sonoro
- [ ] Cliente vê a previsão de pronto
- [ ] Comanda imprimiu na Epson 80 mm (se não: Gestão > Impressão)
- [ ] Marcar "Pronto" e depois "Retirado": cliente vê "Pronto para retirada"

## Passo 3 — Eu confiro (depois de cada pagamento)
- [ ] Banco: pedido em `pedidos`, linha em `transacoes`
- [ ] `taxa_gateway` preenchida? Se ficou 0, ler o log da Vercel (`taxa mercadopago: order sem fee_details`) e ajustar o campo
- [ ] Tela `/super-admin/saude` sem falha nova

## Passo 4 — Outros meios (valor baixo)
- [ ] Cartão (Mercado Pago)
- [ ] PagBank (só se a loja for usar; trocar o gateway ativo em Gestão > Pagamentos e voltar depois)
- [ ] Depois de cada um, repetir o Passo 3

## Passo 5 — Fechar
- [ ] Reembolsar/estornar os pedidos de teste no painel do gateway
- [ ] Desativar o produto "Teste", se criado
- [ ] Trocar os QR codes físicos para `/l/trailer-do-erivan`
