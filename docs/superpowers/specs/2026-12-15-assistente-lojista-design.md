> 16/12: trocado pra só OpenAI (gpt-6.2-sol + gpt-transcribe), decisão do dono. Onde o texto abaixo fala em Sonnet/Anthropic, vale isto.

# Assistente de IA do lojista — desenho (v1)

Data: 2026-12-15. Status: aguardando aprovação do dono.

## Intenção

O dono do estabelecimento fala com o sistema (texto ou áudio, pelo celular) como falaria com um
funcionário, e o assistente faz a mudança de verdade na loja dele, mostrando o que mudou.

## Metas, não-metas, anti-metas

- Metas: executar as ações do dia a dia por texto ou áudio; mostrar antes e depois.
- Fora da v1: pagamentos/credenciais, cancelar ou avançar pedido, fiscal, apagar qualquer coisa,
  enviar campanha a clientes, fotos, complementos, respostas em áudio.
- Anti-metas: mudar outra loja que não a da tela; gravar algo sensível sem o toque em Confirmar;
  dizer que fez algo que não fez.

## Abordagens

1. **Chat próprio com ferramentas fixas (escolhida pelo dono):** só faz o que foi programado.
2. Só sugerir e levar até a tela: mais seguro, mas o lojista continua fazendo o trabalho.
3. Acesso livre ao banco: mais amplo, mas um erro do modelo pode estragar a loja.

## Decidido pelo dono

- Abordagem 1. Confirmação só nas ações sensíveis. Entrada por áudio além de texto.
- Modelo: Sonnet 5.5 (`claude-sonnet-5-5`; o dono disse "provavelmente", então o id fica numa env).

## O que ele faz

| Ação | Confirmação |
|---|---|
| Consultar cardápio, promoções, horário, entrega, status | não grava |
| Pausar / reativar produto (`disponivel_hoje`) | na hora |
| Abrir / fechar a loja | na hora |
| Tempo de preparo | na hora |
| Criar campanha em rascunho | na hora (nada é enviado) |
| Criar produto; editar nome, descrição, categoria, preço (e preço por tamanho) | **Confirmar** |
| Criar, editar, ligar, desligar promoção | **Confirmar** |
| Horários e abertura automática | **Confirmar** |
| Entrega: ligar/desligar, faixas por km, raio, pedido mínimo | **Confirmar** |

## Como se vê

Botão "Assistente" em todas as telas da Gestão, sem cobrir a barra inferior do celular nem o
widget do iFood. Abre um chat (tela cheia no celular, gaveta no computador) com campo de texto e
microfone: toca para gravar, toca para enviar (máx. 2 min). O áudio aparece na conversa já
transcrito ("Você disse: …"). Ação sensível vira um cartão:

```
X-bacon · preço
R$ 25,00  →  R$ 28,00
[ Confirmar ]  [ Cancelar ]
```

## Como é feito (escolhas de quem constrói)

- Rota do Next com a Messages API (`@anthropic-ai/sdk`), laço de ferramentas no servidor.
- **Áudio:** o Claude não recebe áudio. O navegador grava (`MediaRecorder`), o servidor transcreve
  num serviço de transcrição (padrão: OpenAI) e o texto segue o fluxo normal. O áudio não é
  guardado. Alternativa descartada: reconhecimento de voz do navegador (grátis, mas falha em parte
  dos celulares, principalmente iPhone). Envs: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`; sem a segunda,
  o microfone some e o texto funciona.
- O servidor resolve a loja pelo slug + `is_admin_da_loja`, com a sessão do lojista. O modelo não
  recebe nem escolhe `loja_id`. Toda consulta leva `.eq("loja_id", …)` e todo id vindo do modelo é
  conferido contra a loja (a RLS sozinha não basta: super admin passa por ela em qualquer loja).
- A confirmação é do servidor: a ferramenta sensível só devolve uma ação pendente assinada
  (HMAC, curta duração, presa a usuário + loja + valor anterior). Só o POST do botão grava, e
  recusa se o valor atual já mudou.
- Reaproveita a lógica existente, extraída para funções de servidor: pausa de item importado avisa
  o iFood antes; entrega geocodifica e valida faixas no servidor; horário usa `validarHorario`.
- Ambiguidade ("o bacon", com três produtos com bacon): o assistente pergunta qual.
- "Abre a loja" com abertura automática fora do horário: avisa que o cardápio seguirá fechado.
- Uso por loja numa tabela `agente_uso` (mensagens, tokens), com teto diário por loja.
- Liga só nas lojas listadas numa env; começa só com a `loja-teste`.

## Custo estimado

~300 mensagens/mês por loja: cerca de R$ 40 de Sonnet + poucos reais de transcrição. Estimativa;
medir pela `agente_uso` no teste.

## Pronto quando

Na `loja-teste`, pelo navegador e logado como lojista: um pedido por texto e um por áudio; uma ação
na hora e uma com Confirmar (conferidas no banco); Cancelar não grava; tentar mexer em produto de
outra loja é recusado. Depois, desfazer os dados de teste. Sem push até o dono dizer "publica".
