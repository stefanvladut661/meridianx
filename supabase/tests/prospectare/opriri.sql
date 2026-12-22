-- Testele migrării 40 (firmele ținute deoparte, designul demo-ului), pe Postgres local (nu pe producție).
-- Datele lor sunt proprii și se anulează la final.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;

create or replace function pg_temp.verifica(p_ok boolean, p_nume text)
returns text language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'PICAT: %', p_nume; end if;
  return 'ok   ' || p_nume;
end;
$$;
create or replace function pg_temp.id(p_nr integer) returns uuid language sql as $$ select id from public.prospectare_firme where nr = p_nr $$;
create or replace function pg_temp.firma(p_nr integer) returns public.prospectare_firme language sql as $$ select f from public.prospectare_firme f where nr = p_nr $$;
create or replace function pg_temp.termina(p_nr integer, p_extra jsonb) returns jsonb language sql as $$
  select public.prospectare_termina_lot((select id from public.prospectare_dispozitive where nume = 'robot-opriri'),
    jsonb_build_array(jsonb_build_object('nr', p_nr, 'link_demo', 'https://demo.test/' || p_nr) || p_extra)) $$;

insert into public.prospectare_dispozitive (nume, proprietar, token_hash) values ('robot-opriri', 'stefan', repeat('e', 64));
insert into public.prospectare_firme (nr, nume, domeniu, telefon, etapa, link_demo, demo_verificat, site_gata_la)
  select n, 'Oprire ' || n, 'oprire-' || n || '.ro', '0744 000 ' || (n - 880000), 'site_gata', 'https://demo.test/' || n, true, now()
  from generate_series(880101, 880106) n;
insert into public.prospectare_programari (firma_id, canal, zi, sursa, cont_whatsapp) values (pg_temp.id(880101), 'whatsapp', public.prospectare_azi(), 'manual', 1);
update public.prospectare_firme set whatsapp_la = now(), whatsapp_cont = 1, etapa = 'whatsapp_trimis' where nr = 880106;

select pg_temp.verifica(public.prospectare_poate_canal(pg_temp.firma(880101), 'whatsapp'), 'înainte de oprire, firma poate primi WhatsApp');
select pg_temp.verifica(public.prospectare_tine_deoparte(array[pg_temp.id(880101), pg_temp.id(880102)], 'rito', 'demo pe Rito, în refacere', 'test') = 2, 'două firme oprite');
select pg_temp.verifica(public.prospectare_tine_deoparte(array[pg_temp.id(880103)], 'de_verificat', 'de verificat', 'test') = 1, 'altă oprire');
select pg_temp.verifica(public.prospectare_tine_deoparte(array[pg_temp.id(880103), pg_temp.id(880106)], 'rito', 'x', 'test') = 0, 'oprirea existentă rămâne, cea trimisă deja se sare');
select pg_temp.verifica(not public.prospectare_poate_canal(pg_temp.firma(880101), 'whatsapp'), 'oprită: nu poate primi WhatsApp');
select pg_temp.verifica(public.prospectare_motiv_canal(pg_temp.firma(880101), 'whatsapp') = 'ținută deoparte: demo pe Rito, în refacere', 'motivul se vede');
select pg_temp.verifica(not exists (select 1 from public.prospectare_programari where firma_id = pg_temp.id(880101) and stare = 'programata'), 'programarea de WhatsApp s-a anulat');
select pg_temp.verifica((pg_temp.firma(880101)).etapa = 'site_gata' and (pg_temp.firma(880101)).whatsapp_la is null, 'oprită, dar nemarcată trimisă');

select pg_temp.verifica((pg_temp.termina(880101, '{}') -> 'firme' -> 0 ->> 'oprire_ridicata') = 'false' and (pg_temp.firma(880101)).tinuta_cod = 'rito', 'fără design: rămâne oprită');
select pg_temp.verifica(pg_temp.termina(880101, '{"design":"rito-rosu"}') is not null and (pg_temp.firma(880101)).tinuta_cod = 'rito' and (pg_temp.firma(880101)).design = 'rito-rosu', 'tot Rito: rămâne oprită, designul se păstrează');
select pg_temp.verifica(pg_temp.termina(880101, '{"design":"atelier","link_verificat":false}') is not null and (pg_temp.firma(880101)).tinuta_cod = 'rito', 'link neverificat: rămâne oprită');
select pg_temp.verifica((pg_temp.termina(880101, '{"design":"atelier"}') -> 'firme' -> 0 ->> 'oprire_ridicata') = 'true' and (pg_temp.firma(880101)).tinuta_cod is null, 'design nou, publicat: oprirea se ridică');
select pg_temp.verifica(public.prospectare_poate_canal(pg_temp.firma(880101), 'whatsapp'), 'după ridicare poate primi WhatsApp');
select pg_temp.verifica(pg_temp.termina(880102, '{"detalii":{"design":"atelier"}}') is not null and (pg_temp.firma(880102)).tinuta_cod is null, 'designul merge și din detalii');
select pg_temp.verifica(pg_temp.termina(880103, '{"design":"atelier"}') is not null and (pg_temp.firma(880103)).tinuta_cod = 'de_verificat', 'alt motiv: nu se ridică singură');
select pg_temp.verifica((pg_temp.termina(880104, '{"design":"nume cu spații"}') -> 'firme' -> 0 -> 'eroare' ->> 'cod') = 'PR422', 'design greșit: refuzat cu mesaj');
select pg_temp.verifica(pg_temp.termina(880101, '{}') is not null and (pg_temp.firma(880101)).design = 'atelier', 'o publicare fără design nu-l șterge');
select pg_temp.verifica(public.prospectare_ridica_oprirea(pg_temp.id(880103), null, 'test') and (pg_temp.firma(880103)).tinuta_cod is null, 'omul ridică orice oprire');
select pg_temp.verifica(not public.prospectare_ridica_oprirea(pg_temp.id(880103), null, 'test'), 'a doua ridicare nu face nimic');
rollback;
