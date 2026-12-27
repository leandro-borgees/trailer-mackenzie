-- apaga os cupons dos tipos novos; depois reaplicar as três funções de 2027-01-06_cupom_codigo.sql
delete from cupom_codigos where tipo in ('frete', 'brinde');
alter table cupom_codigos drop constraint cupom_codigos_brinde_check, drop constraint cupom_codigos_tipo_check, drop constraint cupom_codigos_valor_check, drop constraint cupom_codigos_check;
alter table cupom_codigos drop column produto_id, drop column so_primeira_compra, drop column no_cardapio;
alter table cupom_codigos
  add constraint cupom_codigos_tipo_check check (tipo in ('valor', 'percentual')),
  add constraint cupom_codigos_valor_check check (valor > 0 and valor <= 500),
  add constraint cupom_codigos_check check (tipo = 'valor' or (valor = trunc(valor) and valor <= 90));
