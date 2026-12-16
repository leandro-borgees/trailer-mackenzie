# Assistente de IA do lojista — plano de implementação

> Execução: inline nesta sessão (superpowers:executing-plans). O dono já aprovou construir.

**Goal:** chat (texto e áudio) na Gestão que executa ações na loja aberta na tela.

**Architecture:** rotas do Next com laço de ferramentas na Messages API; ações sensíveis viram token
HMAC que só a rota `confirmar` executa; áudio é transcrito no servidor antes de virar texto.

**Spec:** `docs/superpowers/specs/2026-12-15-assistente-lojista-design.md`

## Global Constraints

- `loja_id` sai do slug + `is_admin_da_loja`; todo read/write leva `.eq("loja_id", lojaId)`.
- Escritas com o client da sessão; service role só em `agente_uso` / `agente_confirmacoes`.
- Envs: `ASSISTENTE_LOJAS` (slugs, vírgula; vazia = desligado), `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  opcionais `ASSISTENTE_MODELO` (padrão `claude-sonnet-5-5`), `ASSISTENTE_MODELO_AUDIO`
  (padrão `gpt-4o-mini-transcribe`), `ASSISTENTE_LIMITE_DIA` (padrão 150).
- Outra sessão trabalha nesta pasta: commitar só arquivos desta tarefa, por caminho. Sem push.

## Review Focus

1. Usuário admin de duas lojas passa `produto_id` da outra → recusado, nada gravado.
2. Confirmar tocado duas vezes → grava uma vez.
3. Valor mudou entre o cartão e o Confirmar → recusa e pede pra pedir de novo.
4. Token de outro usuário, de outra loja, adulterado ou vencido (10 min) → recusado.
5. Produto com tamanhos e "muda o preço" sem dizer o tamanho → não grava `produtos.preco`, pergunta.

## Tasks

### 1. Ações e ferramentas
- Create `src/lib/assistente/token.ts`: `assinarAcao(a: AcaoAssinada): string`, `lerAcao(t: unknown): AcaoAssinada | null`.
- Create `src/lib/assistente/acoes.ts`: `consultarLoja(ctx)`, `executarDireta(ctx, nome, input)`,
  `preparar(ctx, tipo, params): { titulo, linhas, antes, aplicar() }`; `Ctx = { supabase, lojaId, userId }`.
  `confirmar` chama `preparar` de novo e compara `antes` antes de `aplicar`.
- Create `src/lib/assistente/ferramentas.ts`: schemas + `rodarFerramenta(ctx, nome, input)`.
- Create `src/lib/ifood/pausar-item.ts` e `src/lib/entrega/salvar-config.ts`, extraídos das rotas
  atuais, que passam a chamá-los (comportamento igual).
- Check: `npx tsc --noEmit`, `npm run lint`.

### 2. Rotas, uso e áudio
- Migration `supabase/migrations-aplicadas/2026-12-15_assistente.sql`: `agente_uso`,
  `agente_confirmacoes (id uuid pk)`, RLS sem policy; atualizar o snapshot do schema.
- Create `src/lib/assistente/acesso.ts`, `src/lib/assistente/agente.ts` (laço, máx. 8 voltas).
- Create `POST /api/assistente` `{slug, mensagens:[{de,texto}]}` → `{texto, feitos[], propostas[]}`;
  `POST /api/assistente/confirmar` `{slug, token}` → `{feito}`;
  `POST /api/assistente/transcrever` (FormData `slug`, `audio`) → `{texto}`.
- Check: tsc, lint, `npm run build`.

### 3. Chat
- Create `src/components/admin/assistente/Assistente.tsx`; mount em `gestao/layout.tsx` só se
  `assistenteLigado(slug)`; microfone só se houver `OPENAI_API_KEY` e `MediaRecorder`.
- "Feitos" e cartões vêm do servidor, nunca do texto do modelo.

### 4. Ponta a ponta na loja-teste
- Conta descartável admin da `loja-teste` e de uma loja temporária (pro caso 1); apagar tudo depois.
- Antes das chaves: modelo simulado local via `ANTHROPIC_BASE_URL`, pela tela, conferindo o banco.
- Casos: ação direta, proposta + Confirmar, Cancelar, e Review Focus 1–5.
- Com as chaves do dono: um pedido por texto e um por áudio com os serviços reais.
