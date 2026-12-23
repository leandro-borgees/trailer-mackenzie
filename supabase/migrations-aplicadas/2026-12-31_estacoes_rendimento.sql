-- Estação da cozinha e rendimento da receita (só informação do painel; o checkout não usa).
alter table public.produtos
  add column estacao text check (char_length(estacao) between 1 and 30),
  add column receita_rende integer check (receita_rende between 1 and 1000);
