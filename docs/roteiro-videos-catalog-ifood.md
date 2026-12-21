# Roteiro dos vídeos: homologação do Catalog do iFood

Preparado em 21/12/2026. Os critérios são os da página pública "Critérios de homologação" do Catalog (resumo em
`docs/plano-catalogo-escrita.md`). **O analista do iFood manda o checklist oficial depois que o chamado de homologação é
aberto; este roteiro é o ensaio.** Quando o checklist chegar, comparar item a item e ajustar.

## Regras do iFood para a gravação
- Avaliam a **interface final** (o painel Trailler). Nada de `curl`, Postman ou console: chamada fora da interface
  cancela a reunião.
- Cada cenário em um vídeo (ou capítulo) mostrando **a data e a hora do computador** na tela (relógio do Windows visível).
- Depois de gravar, **exportar os logs HTTP do portal logo em seguida** (a janela de 60 registros por página enche rápido;
  usar "exportar tudo" com filtro de data, como foi feito no Merchant).
- Conta e loja: `loja-teste` (merchant de teste, CNPJ da conta do Portal do Desenvolvedor). Nunca gravar na loja real.

## Antes de gravar (preparação, ~20 min)
- [ ] Publicar o `master` mais recente e conferir o deploy (CI verde). As chaves de TESTE e `catalog` em `IFOOD_MODULOS_ATIVOS` estão na Vercel.
- [ ] Entrar no painel da `loja-teste` > Cardápio. Conferir "Ver no iFood" carregando (conexão viva).
- [ ] Produto A, **com 2 grupos de complementos** (ex.: "Molhos" 0–2 e "Adicionais" 0–3, cada um com preço). Hoje a Batata Frita tem só o grupo "Molhos".
- [ ] Produto B, **com tamanhos** (P/G), para mostrar o grupo "Tamanho" gerado.
- [ ] Produto C, com **acentos e caracteres especiais**: nome com 50+ caracteres e descrição longa (ex.: "Pão de queijo recheado com café — edição ñandú, açaí & crème brûlée"). Outros dois com título em es-CO ("Bandeja paisa grande con ají") e en-US ("Crispy chicken sandwich, extra pickles").
- [ ] **100+ produtos** para o cenário de volume. Ainda não existem na loja de teste: criar em massa (script/importação) ANTES, e confirmar que "Atualizar em lote" > "Marcar todos" lista todos. Só entram os que o Trailler enviou ao iFood, então enviar todos antes (isso também é gravação de "criação").
- [ ] Limpar a bagunça de testes anteriores no iFood de teste (itens duplicados, "Teste 99").
- [ ] Teste de ensaio completo sem gravar.

## Cenários (na ordem sugerida)

| # | Cenário do checklist | Como mostrar no painel | Resultado esperado |
|---|---|---|---|
| 1 | Autenticar | Abrir o painel; "Ver no iFood" > Carregar | Lista carrega (token válido) |
| 2 | Listar catálogos | Mesmo diálogo: linha "N catálogo(s) (DEFAULT)" | Catálogo exibido |
| 3 | Recuperar itens | Mesmo diálogo: categorias e itens com preço e status | Itens iguais aos do portal |
| 4 | Criar categoria e ver no catálogo | Enviar um produto com categoria nova (ex.: "Sobremesas") > Ver no iFood | Categoria criada e visível |
| 5 | Item simples | Enviar produto sem complementos | Item aparece com preço e status |
| 6 | Item com 2+ grupos de modificadores | Enviar o Produto A | Item com os 2 grupos no portal do parceiro |
| 7 | Tamanhos / grupo obrigatório | Enviar o Produto B | Grupo "Tamanho" mín 1 / máx 1 |
| 8 | Mudar preço (propaga em até 2 s) | Cardápio > Editar > preço > Salvar; mostrar o iFood logo depois (cronometrar com o relógio) | Preço novo no iFood em ≤ 2 s |
| 9 | Mudar status | Alternar "Disponível hoje" do produto vinculado | Status no iFood muda em ≤ 2 s |
| 10 | Atualização em massa de preço e status | "Atualizar em lote" > marcar vários > Pausar / Reativar / Reajustar % | Mensagem "N atualizado(s)", conferir no iFood |
| 11 | **Contexto**: preços diferentes por canal | Enviar/atualizar item com preço em "Cardápio Digital" e "Consumo no Local" | Cada canal com o seu preço |
| 12 | **Contexto**: disponibilidade por canal | Mesmo diálogo, "Pausado neste canal" em um canal | Só aquele canal pausado |
| 13 | Item criado num canal não afeta os outros | Mostrar os outros canais intactos | Sem efeito cruzado |
| 14 | **Agendamento de disponibilidade** | Diálogo > "Vender só em dias e horários específicos" > dias e horas > Reenviar | "⏰ 18:00-23:00 …" no iFood; item some fora da janela |
| 15 | Título/descrição 50+ caracteres e especiais | Produto C | Aceito e igual no iFood |
| 16 | Títulos pt-BR, es-CO e en-US com acentos | Produtos C, es-CO e en-US | Acentos preservados |
| 17 | Campos obrigatórios faltando / limites | Tentar enviar produto sem preço (ou nome com 101+ caracteres) | Mensagem clara no painel, **nada enviado ao iFood** |
| 18 | Erro do iFood com mensagem clara (VALIDATION_ERROR / CONFLICT / NOT_FOUND) | Ver cenários 19 e 20 | Mensagem em português, sem texto técnico bruto |
| 19 | Item inexistente (404) | Apagar o item no Portal do Parceiro e, no painel, mudar o preço (ou "Só aplicar os canais") | "O iFood não encontrou o produto… Reenvie." |
| 20 | Conflito (409) | Enviar um produto novo cujo item já exista no iFood com o mesmo código (ver observação) | "Conflito no iFood… confira Ver no iFood" |
| 21 | Volume: 100+ itens em até 10 s | "Atualizar em lote" > Marcar todos > Pausar / Reativar, com o relógio visível | Conclui em ≤ 10 s; sem requisição repetida nos logs |
| 22 | Reenvio não duplica | Reenviar um produto e abrir "Ver no iFood" | Continua um item só |

### Cenários que a interface NÃO consegue demonstrar (combinar com o analista)
O Trailler nunca monta JSON inválido nem chama a API de forma crua, então estes só aparecem nos **logs** ou nos testes
automatizados. Perguntar ao analista se aceitam isso no lugar do vídeo:
- **JSON inválido (400):** a interface valida antes de enviar; mostrar o cenário 17 (campo faltando) e citar o teste automatizado.
- **Rate limit (429):** tratado e traduzido ("aguarde um minuto") e repetido só se o `Retry-After` for ≤ 5 s; coberto por teste (`repetir.test.ts`, `erros-catalogo.test.ts`). Sem como provocar na loja de teste.
- **Timeout acima de 30 s / 5xx:** repete até 3 tentativas com espera crescente (500 ms, depois 1 s) e para; **nunca repete 4xx**. Coberto por teste.
- **Requisições concorrentes:** ids determinísticos (reenviar atualiza, não duplica) e lote deduplicado por item; coberto por teste. Pode-se mostrar dois cliques seguidos em "Enviar ao iFood" sem duplicar (cenário 22).

## Pontos em aberto antes de pedir a homologação
1. **Datas especiais** (feriados) do agendamento: não há formato na documentação pública nem o assistente do portal sabe. Perguntar ao analista como enviar.
2. **Mudar só o horário** exige reenviar o item inteiro. Se o checklist pedir a edição isolada, falta implementar.
3. **Textos "pt-BR, es-CO e en-US":** interpretado como títulos com acento nesses idiomas (cenário 16). Confirmar com o analista se há mais exigência.
4. **Cenário 20 (conflito):** não sabemos como provocar CONFLICT de forma limpa na loja de teste; combinar com o analista ou omitir se o iFood devolver sucesso ao reaproveitar o `externalCode`.
5. **Preço por canal só é observável** em catálogos que existam: a conta de teste hoje só tem o catálogo DEFAULT (Entrega). Pedir ao iFood o catálogo WHITELABEL/INDOOR no merchant de teste, ou mostrar pelo Portal do Parceiro.
6. Pizza, combo e multi-catálogo ("se aplicável") **não estão implementados**; não pedir esses módulos.
7. Produtos importados do iFood (não enviados pelo Trailler) ficam **fora do lote**: usar só produtos enviados pelo painel nas gravações.

## Depois de gravar
- Nomear os arquivos com o número do cenário (`01-autenticar.mp4`, …).
- Exportar os logs do portal (todos os eventos do dia, sem filtro de rota) e guardar junto com os vídeos.
- Abrir o chamado de homologação (categoria correta, módulo Catalog, CNPJ da conta), anexar vídeos e logs.
- Se o analista pedir repetição ao vivo, usar a mesma preparação acima.
