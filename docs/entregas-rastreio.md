# Central de entregas, rastreio do cliente e painel do entregador (23/12/2026)

- Telas: Gestão > Entregas, `/acompanhar/<token>` (cliente, sem login, só leitura, 24 h) e `/entregar/<token>` (entregador, 12 h). Tokens assinados, um escopo cada.
- "Atrasada": passou o horário prometido (`pronto_estimado_em`, que na entrega do site já inclui o acréscimo, ou o agendado do canal). Soma-se às outras contagens.
- Rota por ruas: só com `ORS_API_KEY` (openrouteservice, perfil de carro). Sem ela não há linha no mapa. Formato do cabeçalho de autenticação, cota e termos de uso comercial NÃO foram confirmados na documentação: conferir antes de ligar.
- Confirmar entrega e "Tive um problema" no link dependem da migration `supabase/migrations-pendentes/2026-12-30_entrega_link_entregador.sql` (não aplicada). Sem ela os botões não aparecem.
- Mapa: tiles públicos do OpenStreetMap (sem garantia de serviço; para volume, contratar um provedor).
- GPS no navegador para com a tela apagada ou em segundo plano. Só a última posição é guardada e apagada ao sair de "a caminho".
- Demonstração: `/entregar/demo` e `/acompanhar/demo`.
- Teste da migration: `supabase/tests/entrega-link/rodar.mjs` (`PG_BIN`, `PG_DEPS`).
