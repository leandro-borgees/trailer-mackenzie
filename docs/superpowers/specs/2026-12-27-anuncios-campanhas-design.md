# Campanhas de anúncio dentro do TeiFood

Pedido do dono (27/12): criar anúncio de Facebook, Instagram ou Reels sobre a loja, uma promoção ou o que quiser, tudo no
TeiFood e de forma simples, com ajuda de IA, métricas por campanha e visual premium inspirado em Google Ads e Meta Ads.

## Tela
- **Lista:** resumo do período (painel atual), depois as campanhas com imagem, objetivo, onde roda, situação e números.
- **Detalhe de uma campanha:** números só dela, gráfico por dia, caminho até o pedido (exibições, alcance, cliques,
  pedidos) e "O que ajustar" (regras fixas sobre os números, sem IA).
- **Criar:** passo a passo com prévia ao lado. Começa por "Montar com IA": a pessoa escreve o que quer numa frase e a IA
  preenche; ela revisa cada passo.
  1. Objetivo: mais pedidos (só com Pixel), visitas no cardápio, ficar conhecido.
  2. Público: distância, idade, gênero, interesses (opcional).
  3. O que divulgar: produto, promoção ativa, a loja ou outro; foto ou vídeo (do produto ou enviado).
  4. Onde: Instagram, Facebook ou os dois; feed, stories, reels.
  5. Investimento, dias, nome e revisão. Nasce pausada; só gasta depois de confirmar.

## Decisões
- Só as 4 permissões já pedidas à Meta. Instagram usa a conta ligada à conta de anúncios ou à Página e, sem nenhuma,
  a identidade que a Meta cria a partir da Página. Confirmar contra a Meta real depois da aprovação.
- "Mensagens no WhatsApp" fica fora (exige WhatsApp ligado à Página).
- Mídia enviada vai para o bucket `produtos-imagens` em `<loja>/anuncios/`; o servidor só aceita endereço desse prefixo.
- Uma coluna nova `meta_ads_campanhas.config jsonb` guarda as escolhas. Campanhas antigas ficam com ela nula.
- Nada é publicado antes da aprovação da Meta (ramo `anuncios-conectar`).

## Abordagens
- **Passo a passo com IA preenchendo (escolhida):** a pessoa vê e corrige cada escolha.
- Só conversa com a IA: rápido, mas esconde o que vai ser cobrado.
- Formulário único longo como hoje: não comporta as novas escolhas no celular.
