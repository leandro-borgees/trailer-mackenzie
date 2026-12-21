# Mensagem do chamado: homologação do Catalog (iFood)

Rascunho para colar no chamado de suporte do Portal do Desenvolvedor. Preencher os campos entre [colchetes].
Não enviar sem conferir: o chamado é aberto pelo dono do app.

**Assunto:** Homologação do módulo Catalog — aplicação PDV distribuída (Trailler / MesaViva)

Olá, equipe iFood!

Terminamos o desenvolvimento do módulo **Catalog** na nossa aplicação (PDV, app distribuído) e gostaríamos de agendar a homologação.

**Dados**
- Aplicação: [nome do app no Portal] — ID do app: [client id do app de homologação, só o ID]
- CNPJ da conta: [CNPJ]
- Merchant de teste: [merchantId da loja de teste]
- Módulos já homologados: Orders, Events e Merchant

**O que a aplicação faz no Catalog (pela interface, não por chamada direta)**
1. Autenticação, listagem de catálogos e leitura de categorias e itens.
2. Criação de categoria e de item (item simples, com tamanhos e com 2 ou mais grupos de complementos, com preço e mínimo/máximo).
3. Atualização de preço e de status de um item e **em massa** (lote com acompanhamento do batch, 100+ itens concluídos em poucos segundos, sem requisição repetida).
4. **Customização por contexto** (`contextModifiers`): preço e disponibilidade diferentes por canal (Entrega, Cardápio Digital, Consumo no Local).
5. **Agendamento de disponibilidade** por dias da semana e horário (`shifts`).
6. Validações antes de enviar (título até 100 caracteres, descrição até 500, preço positivo, status AVAILABLE/UNAVAILABLE) e mensagens claras em português para CONFLICT, NOT_FOUND e erros de validação; nova tentativa com espera crescente só em timeout e 5xx, nunca em 4xx.

**Não implementado (itens "se aplicável")**: pizza, combo e multi-catálogo. Não estamos pedindo homologação desses.

**Dúvidas, para evitar retrabalho**
1. **Datas especiais** do agendamento de disponibilidade (feriados): qual é o formato do campo? Não encontramos na documentação pública. Hoje enviamos `shifts` com `startTime`, `endTime` e um booleano por dia da semana, e o iFood devolve igual na leitura.
2. Para alterar **só o horário** de um item, é preciso reenviar o item inteiro (`PUT /items`)? Existe endpoint próprio?
3. O merchant de teste só tem o catálogo **DEFAULT** (Entrega). Podem habilitar **WHITELABEL** e **INDOOR** nele, para demonstrarmos preço e status por canal?
4. Sobre "títulos em pt-BR, es-CO e en-US com acentos": basta aceitar e preservar esses textos nos campos nome e descrição, ou há outra exigência?
5. Cenários que a interface não consegue provocar (JSON inválido, rate limit, timeout acima de 30 s): aceitam testes automatizados e logs no lugar do vídeo?

Aguardamos o checklist oficial para gravarmos os vídeos (com data e hora do computador visíveis) e exportarmos os logs logo em seguida.

Obrigado!
[Nome] — [contato]
