# Acesso por funcionário (desenho, nada implementado)

## Regra principal
Não mudar `is_admin_da_loja`: dezenas de políticas e RPCs dependem dela, e alargar daria tudo ao funcionário.
Funcionário não entra em `loja_admins`.

## Dados
- `loja_funcionarios (loja_id, usuario_id, papel, ativo)`.
- `pode_na_loja(loja_id, acao)`: verdadeiro para admin, ou funcionário ativo cujo papel permite a ação.

## Papéis (fixos, sem tela de permissão por item)
| Papel | Pode |
|---|---|
| Atendente | Pedidos, venda de balcão, fiado (receber) |
| Caixa | Atendente + abrir/fechar caixa, sangria, desconto, cancelar |
| Cozinha | Produção (marcar pronto) |

Cardápio, preços, financeiro, relatórios, clientes (exportar), integrações e configurações: só o dono.

## Como entrar
Mesmo link assinado do convite de lojista (`src/lib/loja/convite.ts`), com o papel dentro. O dono desativa na hora.

## Ordem de implantação
1. Tabela, função e convite.
2. Trocar a checagem, uma a uma, só nas RPCs do papel (status, entrega, `balcao_*`, `caixa_*`) com teste de recusa.
3. Leitura: políticas novas de `select` só nas tabelas que a tela usa; `perfis` e segredos continuam fechados.
4. Menu filtrado pelo papel e `requireAdminDaLoja` por rota (rota sem permissão declarada = só dono).

## Decidir
Login por e-mail (proposta) ou PIN num aparelho compartilhado? Desconto tem limite para o papel Caixa?
