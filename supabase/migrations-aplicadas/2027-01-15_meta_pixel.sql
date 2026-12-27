-- ID do Pixel da Meta de cada loja (vazio = desligado). Vai pra dentro de um script: só dígitos.
alter table public.loja_config add column if not exists meta_pixel_id text check (meta_pixel_id ~ '^[0-9]{10,20}$');
