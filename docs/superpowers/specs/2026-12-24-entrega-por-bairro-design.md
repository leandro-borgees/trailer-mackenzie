# Entrega por bairro (proposta, nada implementado)

Fica de fora agora porque exige mexer em Configurações e no checkout (em obra por outra frente) e na trava de taxa do banco.

## Desenho
- `loja_config.entrega_por` = `distancia` (padrão, nada muda) ou `bairro`; `loja_config.bairros_entrega` = `[{nome, taxa, pedido_minimo?}]`.
- O bairro vem do CEP consultado no servidor, não do texto digitado (senão dá para escolher a taxa mais barata).
  CEP sem bairro ou bairro fora da lista: "não entregamos aí".
- `criar_pedido_entrega` e `balcao_vender` recusam taxa diferente da regra conforme o modo (hoje só `_entrega_faixa`).
- `lerConfigEntrega` deve ler as colunas novas numa consulta separada e tolerante: coluna ausente não pode parar a entrega.
- Fora: relatório de margem por faixa (continua só para distância).
