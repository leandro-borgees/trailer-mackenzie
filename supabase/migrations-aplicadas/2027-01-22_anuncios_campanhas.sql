-- Escolhas da campanha (objetivo, público, mídia, onde, total) e um bucket para as fotos e vídeos de anúncio.
alter table meta_ads_campanhas add column config jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anuncios-midia', 'anuncios-midia', true, 52428800, array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])
on conflict (id) do nothing;

create policy "anuncios-midia: admin da loja insere" on storage.objects
  for insert with check (bucket_id = 'anuncios-midia' and is_admin_da_loja((split_part(name, '/', 1))::uuid));
create policy "anuncios-midia: admin da loja remove" on storage.objects
  for delete using (bucket_id = 'anuncios-midia' and is_admin_da_loja((split_part(name, '/', 1))::uuid));

-- rollback:
-- drop policy "anuncios-midia: admin da loja insere" on storage.objects;
-- drop policy "anuncios-midia: admin da loja remove" on storage.objects;
-- delete from storage.buckets where id = 'anuncios-midia';  -- só com o bucket vazio
-- alter table meta_ads_campanhas drop column config;
