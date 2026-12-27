# App no celular e aviso de pedido novo — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** convidar cliente e lojista a instalar o site como app e avisar o lojista de pedido novo com o app fechado.

**Architecture:** um componente de convite apoiado em regras puras e num capturador global do `beforeinstallprompt`. O aviso sai do banco: gatilho em `pedidos` chama `/api/push/pedido-novo` por `pg_net`, e a rota envia web push aos aparelhos do painel, guardados em tabela própria.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Tailwind v4, Supabase (RLS, `pg_net`, Vault), `web-push`, Vitest, Postgres 17 descartável.

**Spec:** `docs/superpowers/specs/2026-12-27-app-no-celular-design.md`

## Global Constraints

- Ler o guia em `node_modules/next/dist/docs/` antes de usar API do Next (AGENTS.md).
- Commit local por tarefa. Push, publicação e migration em produção só quando o dono mandar.
- Nunca criar pedido de teste fora da `loja-teste`.
- "Agora não" esconde o convite por 14 dias.
- Aviso: `urgency: "high"`, `TTL: 600`; sem nome, telefone nem endereço do cliente.
- Segredo: Vault `cron_secret_ifood` = env `CRON_SECRET`. Destino: `https://teifood.com.br/api/push/pedido-novo`.
- Ícone continua o do TeiFood.
- O gatilho nunca pode fazer um pedido falhar.

## Review Focus

1. Cliente e lojista no mesmo aparelho: desligar promoções não pode matar o aviso de pedido (Tarefa 5).
2. Inscrição vencida (404/410) ou mesmo aparelho repetido: apaga/deduplica, sem erro e sem dois avisos (Tarefa 4).
3. Permissão de notificação já negada: o cartão explica como liberar, em vez de falhar calado (Tarefa 5).
4. Link aberto no Instagram/WhatsApp ou no Chrome do iPhone: instrução certa, sem botão que não faz nada (Tarefa 1).
5. Vários pedidos seguidos: um aviso por pedido, um não apaga o outro (Tarefa 4).

---

### Task 1: Regras de instalação e capturador

**Files:**
- Create: `src/lib/app/instalacao.ts`, `src/lib/app/instalacao.test.ts`, `src/lib/app/instalacao-client.ts`, `src/components/app/CapturaInstalacao.tsx`
- Modify: `src/app/layout.tsx` (renderizar `<CapturaInstalacao />` no layout raiz: o login fica fora de `/l/<slug>` e o evento pode disparar antes de chegar ao painel)

**Interfaces (Produces):**
- `type Ambiente = "instalado" | "embutido" | "ios" | "outro"`
- `detectarAmbiente(userAgent: string, standalone: boolean): Ambiente`
- `conviteSilenciado(dispensadoEm: number | null, agora: number): boolean`
- `useInstalacao(): { ambiente: Ambiente | null; podeInstalar: boolean; instalar: () => Promise<void> }` (`ambiente` é `null` no servidor)

- [ ] **Step 1: Teste**

```ts
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
it("instalado vence tudo", () => expect(detectarAmbiente(IPHONE, true)).toBe("instalado"));
it("iPhone no Safari e no Chrome", () => {
  expect(detectarAmbiente(IPHONE, false)).toBe("ios");
  expect(detectarAmbiente(IPHONE.replace("Version/18.0", "CriOS/130.0"), false)).toBe("ios");
});
it("navegador de dentro de outro app", () => {
  for (const marca of [" Instagram 350.0", " [FBAN/FBIOS]", " [FB_IAB/FB4A]"]) expect(detectarAmbiente(IPHONE + marca, false)).toBe("embutido");
  expect(detectarAmbiente(ANDROID.replace("Android 14)", "Android 14; wv)"), false)).toBe("embutido");
});
it("Android comum", () => expect(detectarAmbiente(ANDROID, false)).toBe("outro"));
it("silêncio de 14 dias", () => {
  const dia = 86_400_000;
  expect(conviteSilenciado(null, 0)).toBe(false);
  expect(conviteSilenciado(0, 13 * dia)).toBe(true);
  expect(conviteSilenciado(0, 14 * dia)).toBe(false);
});
```

- [ ] **Step 2:** `npx vitest run src/lib/app/instalacao.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `instalacao.ts`. O WhatsApp no Android abre em webview (`wv`); no iPhone abre no Safari ou numa folha sem marca própria, então cai em `ios`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** `instalacao-client.ts`: ouvir `beforeinstallprompt` (com `preventDefault`) e `appinstalled` no nível do módulo, guardar sempre o evento mais recente numa loja lida por `useSyncExternalStore`. Standalone = `matchMedia("(display-mode: standalone)")` ou `navigator.standalone`. `CapturaInstalacao` importa o módulo e registra `/sw.js` se houver `serviceWorker` (registrar não pede permissão).
- [ ] **Step 6:** `npx tsc --noEmit` sem erro. Commit `feat: detectar e capturar instalação do app`.

### Task 2: Convite do cliente e nome do app do painel

**Files:**
- Create: `src/components/app/ConviteInstalar.tsx`, `src/lib/app/manifest.ts`, `src/lib/app/manifest.test.ts`
- Modify: `src/app/l/[lojaSlug]/manifest.webmanifest/route.ts`, `gestao/layout.tsx` (`generateMetadata`), `pedido/[id]/PedidoTrackingView.tsx`, `perfil/PerfilClient.tsx`

**Interfaces:**
- Consumes: `useInstalacao`, `conviteSilenciado`.
- Produces: `montarManifest(loja: { slug: string; nome: string }, painel: boolean)`; `<ConviteInstalar chave={string} fixo={boolean} className? />`

- [ ] **Step 1: Teste**

```ts
const loja = { slug: "x", nome: "Lanches X" };
it("cliente", () => expect(montarManifest(loja, false)).toMatchObject({ id: "/l/x/cardapio", start_url: "/l/x/cardapio", name: "Lanches X", short_name: "Lanches X" }));
it("painel tem nome próprio", () => expect(montarManifest(loja, true)).toMatchObject({ start_url: "/l/x/gestao", name: "Lanches X (painel)", short_name: "Painel Lanches X" }));
```

- [ ] **Step 2:** `npx vitest run src/lib/app/manifest.test.ts` → FAIL.
- [ ] **Step 3:** Mover a montagem da rota para `manifest.ts`; no layout da Gestão, acrescentar `appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Painel <nome>" }`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** `ConviteInstalar`: nada se `ambiente` for `null` ou `instalado`, ou (quando `!fixo`) se silenciado em `localStorage["app-convite:<chave>"]`. Textos:
  - `podeInstalar`: "Instale o app e peça de novo com um toque." + botão "Instalar".
  - `ios`: "No iPhone: toque em Compartilhar e depois em Adicionar à Tela de Início."
  - `embutido`: "Para instalar, abra este link no Chrome ou no Safari."
  - `outro` sem `podeInstalar`: só quando `fixo` ou `chave` começa com `painel:`: "Abra o menu do navegador e toque em Instalar app."
  - `!fixo` ganha "Agora não". `localStorage` em `try/catch`.
- [ ] **Step 6:** Colocar no acompanhamento (depois do aviso de "Pedido confirmado", quando o pedido não está cancelado nem `aguardando_pagamento`; `chave={loja.slug}`) e no Perfil (`fixo`, na seção Preferências), no estilo `cartao` do cliente. Convidado no iPhone lê também: "Este pedido continua aqui no navegador; o app instalado pode não mostrá-lo."
- [ ] **Step 7:** `npx tsc --noEmit`; abrir as duas telas em modo demonstração, largura de celular, sem erro no console. Commit `feat: convite para instalar o app`.

### Task 3: Banco — aparelhos do painel e gatilho

**Files:**
- Create: `supabase/migrations-pendentes/2027-01-12_push_painel.sql`, `2027-01-13_aviso_pedido_novo.sql`, os dois `_rollback_*`, `supabase/tests/aviso-pedido/rodar.mjs`

**Interfaces (Produces):**
- Tabela `push_inscricoes_painel(id uuid pk, loja_id uuid → lojas, user_id uuid → perfis, endpoint text, p256dh text, auth text, criado_em timestamptz, unique(user_id, loja_id, endpoint))`, FKs com `on delete cascade`.
- POST do gatilho: corpo `{ pedido_id, motivo: "novo" | "sem_estoque" }`.

**Regras da 12:** RLS; select/insert/update com `user_id = auth.uid() and is_admin_da_loja(loja_id)`; delete só com `user_id = auth.uid()`; nada para `anon`. Acrescentar `'push_pedido'` ao check `eventos_saude_tipo_check` (lista atual em `2026-12-28_entrega_ifood_shipping.sql`, conferir se nenhuma migration posterior acrescentou tipo).

**Regras da 13:** função `_avisar_pedido_novo()` `security definer`, `search_path` fixo, sem execute para `public`, `anon`, `authenticated`; gatilho `after insert or update of status, estoque_pendente_em on pedidos for each row`.

| Operação | Condição (sempre `origem <> 'balcao'`) | motivo |
| --- | --- | --- |
| insert | `status in ('recebido','em_preparo')` | `novo` |
| update | `old.status = 'aguardando_pagamento'`, novo em `('recebido','em_preparo')`, `old.estoque_pendente_em is null` | `novo` |
| update | `estoque_pendente_em` passa de nulo a preenchido | `sem_estoque` |

Sem o segredo no Vault, retorna sem chamar. A chamada `net.http_post(url := …, headers := …, body := …, timeout_milliseconds := 25000)` fica em `begin … exception when others then raise warning`.

- [ ] **Step 1:** Escrever `rodar.mjs` no molde de `supabase/tests/convidado/rodar.mjs` (porta 54981). Mínimo: `lojas`, `perfis`, `pedidos(id, loja_id, status, origem, estoque_pendente_em)`, `eventos_saude` com o check, `auth.uid()` lendo `current_setting('app.uid')`, `is_admin_da_loja` sobre `loja_admins`, `vault.decrypted_secrets`, `net.http_post` que grava em `net.chamadas` e levanta erro quando `app.net_falha = '1'`. Casos (`ok`):
  - insert `ifood`/`em_preparo` e `99food`/`recebido` → 1 chamada cada, com o header `Bearer <segredo>` e a URL exata;
  - `proprio` e WhatsApp: insert `aguardando_pagamento` → 0; update para `em_preparo` → 1; repetir o update → 0 a mais;
  - na entrega com aceite: `aguardando_pagamento` → `recebido` = 1; `recebido` → `em_preparo` = 0 a mais;
  - `balcao`/`em_preparo` → 0; insert `ifood`/`cancelado` e `retirado` → 0;
  - `estoque_pendente_em` preenchido → 1 `sem_estoque`; depois liberar para `em_preparo` → 0 a mais;
  - `net_falha` e segredo ausente → o pedido é gravado do mesmo jeito;
  - RLS: admin insere a própria; não-admin e outra loja são recusados; não lê a de outro usuário;
  - os dois rollbacks rodam sem erro.
  - o teste carrega o SQL real de `estoque_liberar_pedido_pago` (de `2026-12-17_estoque.sql`, que muda status e `estoque_pendente_em` num `UPDATE` só) para o caso de liberação;
  - `is_admin_da_loja` do teste igual à do schema (super admin também passa).
- [ ] **Step 2:** `node supabase/tests/aviso-pedido/rodar.mjs` (com `PG_BIN` e `PG_DEPS`) → falha por migration ausente.
- [ ] **Step 3:** Escrever as duas migrations e os rollbacks.
- [ ] **Step 4:** Mesmo comando → `0 falharam`. Commit `feat: banco do aviso de pedido novo`.

### Task 4: Envio do aviso

**Files:**
- Create: `src/lib/push/aviso-pedido.ts`, `src/lib/push/aviso-pedido.test.ts`, `src/app/api/push/pedido-novo/route.ts`
- Modify: `public/sw.js`, `src/lib/saude/registrar.ts`, `src/lib/data/saude-admin.ts`, `src/app/super-admin/saude/page.tsx` (tipo `push_pedido`, rótulo "Falha no aviso de pedido novo")

**Interfaces (Produces):**
- `montarAviso(pedido: { id; numero?; origem?; origem_codigo?; canal?; valor_total: number }, slug: string, motivo: "novo" | "sem_estoque"): { titulo: string; corpo: string; url: string; tag: string }`
- `aparelhosParaEnviar<T extends { user_id: string; endpoint: string }>(inscricoes: T[], admins: string[]): T[]`

- [ ] **Step 1: Teste**

```ts
const base = { id: "abc", numero: 1023, origem: "proprio", valor_total: 45 };
it("site", () => expect(montarAviso(base, "x", "novo")).toEqual({ titulo: "Pedido novo #1023", corpo: "Site · R$ 45,00", url: "/l/x/gestao/pedidos", tag: "pedido-abc" }));
it("canais", () => {
  expect(montarAviso({ ...base, origem: "ifood", origem_codigo: "4821" }, "x", "novo")).toMatchObject({ titulo: "Pedido novo #4821", corpo: "iFood · R$ 45,00" });
  expect(montarAviso({ ...base, canal: "whatsapp" }, "x", "novo").corpo).toBe("WhatsApp · R$ 45,00");
});
it("sem estoque", () => expect(montarAviso(base, "x", "sem_estoque")).toMatchObject({ titulo: "Pedido #1023 precisa de você", corpo: "Pago, mas sem estoque · R$ 45,00" }));
it("só admin atual, um envio por aparelho", () => {
  const i = [{ user_id: "a", endpoint: "e1" }, { user_id: "b", endpoint: "e1" }, { user_id: "z", endpoint: "e2" }];
  expect(aparelhosParaEnviar(i, ["a", "b"])).toEqual([i[0]]);
});
```

- [ ] **Step 2:** `npx vitest run src/lib/push/aviso-pedido.test.ts` → FAIL.
- [ ] **Step 3:** Implementar com `numeroCurto`, `nomeOrigem`, `origemExibida` e `formatMoney`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Rota `POST`: conferir `Bearer CRON_SECRET` com `timingSafeEqual` (como em `api/integracoes/ifood/poll/route.ts`), 401 senão; ler pedido, `lojas.slug` e inscrições com `createServiceRoleClient`; os `admins` são `loja_admins.perfil_id` da loja mais os `perfis.id` com `is_super_admin` (igual a `is_admin_da_loja`); `novo` exige `status in ('recebido','em_preparo')`, `sem_estoque` exige `estoque_pendente_em`; sem VAPID ou sem aparelho, 200 com `enviadas: 0`. Enviar com `{ urgency: "high", TTL: 600 }`; apagar 404/410 pelo `id`; outras recusas → `registrarFalha({ tipo: "push_pedido", lojaId, mensagem })`.
- [ ] **Step 6:** `sw.js`: passar `tag: dados.tag`, `renotify: Boolean(dados.tag)`, `vibrate: [300, 150, 300]` quando houver `tag`. Avisos sem `tag` seguem como hoje.
- [ ] **Step 7:** `npx tsc --noEmit` e `npx eslint src/app/api/push src/lib/push`; com o `dev` de pé, `POST` sem cabeçalho → 401. Commit `feat: enviar aviso de pedido novo ao lojista`.

### Task 5: Ativar no painel

**Files:**
- Create: `src/lib/push/push-painel.ts`, `src/lib/push/estado-aviso.ts`, `src/lib/push/estado-aviso.test.ts`, `src/components/app/CartaoAppPainel.tsx`
- Modify: `src/lib/push/push-client.ts`, `gestao/AdminDashboardView.tsx`, `gestao/loja/LojaBrandingView.tsx`, `components/admin/mesaviva/app-shell.tsx` (`useSair`), `components/ui/AdminLogoutButton.tsx`, `app/l/[lojaSlug]/perfil/PerfilClient.tsx` (`sair`)

**Interfaces:**
- Consumes: `useInstalacao`, `conviteSilenciado`, `ConviteInstalar`, tabela da Tarefa 3, `useGestao().lojaId`.
- Produces: `estadoDoAviso(e: { suportado: boolean; ambiente: Ambiente; permissao: "default" | "granted" | "denied"; inscrito: boolean }): "sem_suporte" | "instalar_antes" | "bloqueado" | "desligado" | "ligado"`; `ativarAvisosPainel(lojaId)`, `desativarAvisosPainel(lojaId)`, `avisosPainelAtivos(lojaId): Promise<boolean>`, `removerAparelhoDoPainel(): Promise<void>` (nunca lança).

- [ ] **Step 1: Teste**

```ts
const base = { suportado: true, ambiente: "outro", permissao: "default", inscrito: false } as const;
it("estados do aviso", () => {
  expect(estadoDoAviso(base)).toBe("desligado");
  expect(estadoDoAviso({ ...base, ambiente: "ios", suportado: false })).toBe("instalar_antes");
  expect(estadoDoAviso({ ...base, suportado: false })).toBe("sem_suporte");
  expect(estadoDoAviso({ ...base, permissao: "denied" })).toBe("bloqueado");
  expect(estadoDoAviso({ ...base, permissao: "granted", inscrito: true })).toBe("ligado");
});
```

- [ ] **Step 2:** `npx vitest run src/lib/push/estado-aviso.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `estado-aviso.ts`; mesmo comando → PASS.
- [ ] **Step 4:** Em `push-client.ts`, exportar `obterInscricao(): Promise<PushSubscription>` (permissão, registro, subscribe, extraído de `inscrever`) e **tirar o `unsubscribe()`** de `desativarNotificacoesCardapio`: cliente e painel dividem a mesma inscrição do navegador, às vezes com contas diferentes, e o RLS não deixa um enxergar o outro. Desligar é só apagar a linha do banco. `ligado` = existe linha em `push_inscricoes_painel` para este endpoint, usuário e loja. `removerAparelhoDoPainel` apaga as linhas do usuário com o endpoint deste aparelho e é chamado nos três "Sair" antes do `signOut`.
- [ ] **Step 5:** `CartaoAppPainel({ fixo })`: passo 1 é `ConviteInstalar` (`chave="painel:<slug>"`, texto do botão "Instalar o painel"); passo 2 por estado:
  - `desligado`: botão "Ativar avisos de pedido neste aparelho";
  - `ligado`: "Avisos de pedido ligados neste aparelho." + "Desligar";
  - `instalar_antes`: "No iPhone, instale primeiro e abra pelo ícone para ligar os avisos.";
  - `bloqueado`: "As notificações estão bloqueadas. Libere nas configurações do navegador para este site.";
  - `sem_suporte`: "Este navegador não recebe notificações."
  Abaixo: "O aviso toca uma vez. Economia de bateria pode atrasar." Sem `lojaId` (demonstração), o botão não grava.
- [ ] **Step 6:** No Início (antes de `turno(...)`, só `!fixo`: some quando instalado e ligado, ou dispensado por 14 dias) e em Configurações, aba "loja", `Panel id="aplicativo"` com `fixo`; `ABA_DA_ANCORA.aplicativo = "loja"`.
- [ ] **Step 7:** `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`; conferir Início e Configurações em demonstração, celular e desktop. Commit `feat: ativar avisos de pedido no painel`.

### Task 6: Colocar no ar e ensaiar

**Files:** Modify: `CLAUDE.md` (seção curta), `schema-ifood-condominio.sql`, mover as migrations para `migrations-aplicadas/`, spec (situação).

- [ ] **Step 1:** Pedir ao dono o "pode" para banco e publicação.
- [ ] **Step 2:** Antes, ler em produção a definição atual de `eventos_saude_tipo_check`: a 12 reescreve a lista inteira e não pode apagar um tipo que só exista no banco. Aplicar a 12; `get_advisors` de segurança sem achado novo.
- [ ] **Step 3:** Publicar (push no `master`); CI verde com `gh run list --limit 3`.
- [ ] **Step 4:** Aplicar a 13. Conferir que o Vault tem `cron_secret_ifood` (só o nome, nunca o valor).
- [ ] **Step 5:** Dono: no Android e no iPhone, instalar o painel da `loja-teste`, ligar avisos, fechar o app e gerar um pedido lá. Conferir `net._http_response` (200) e `eventos_saude`. No Android, conferir que os caminhos login → painel → Instalar e Perfil → "Acessar gestão" → Instalar instalam o painel, não o cardápio. Instalar também o cardápio e outra loja, para ver o efeito do `scope: "/"` e se `/login` abre dentro do app; corrigir se atrapalhar.
- [ ] **Step 6:** Registrar em `CLAUDE.md` e no snapshot o que foi e o que não foi testado. Commit `docs: app no celular e aviso de pedido`.
