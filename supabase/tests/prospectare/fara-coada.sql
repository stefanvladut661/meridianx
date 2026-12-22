-- Testele migrării 41 (trimiterea pe WhatsApp fără coadă), pe Postgres local (nu pe producție).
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
-- Cere ca instrucțiunea să fie refuzată cu codul dat.
create or replace function pg_temp.refuz(p_sql text, p_cod text, p_nume text)
returns text language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_cod then return 'ok   ' || p_nume; end if;
    raise exception 'PICAT: % (cod %, %)', p_nume, sqlstate, sqlerrm;
  end;
  raise exception 'PICAT: % (a trecut)', p_nume;
end;
$$;
create or replace function pg_temp.id(p_nr integer) returns uuid language sql as $$ select id from public.prospectare_firme where nr = p_nr $$;
create or replace function pg_temp.firma(p_nr integer) returns public.prospectare_firme language sql as $$ select f from public.prospectare_firme f where nr = p_nr $$;
create or replace function pg_temp.in_lista(p_nr integer) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(public.prospectare_whatsapp_pagina(2000) -> 'firme') x where (x ->> 'nr')::integer = p_nr) $$;
create or replace function pg_temp.pozitia(p_nr integer) returns bigint language sql as $$
  select n from jsonb_array_elements(public.prospectare_whatsapp_pagina(2000) -> 'firme') with ordinality x(v, n) where (v ->> 'nr')::integer = p_nr $$;
create or replace function pg_temp.completeaza(p_nr integer, p_extra jsonb) returns jsonb language sql as $$
  select public.prospectare_completeaza_lot((select id from public.prospectare_dispozitive where nume = 'robot-fara-coada'),
    jsonb_build_array(jsonb_build_object('nr', p_nr) || p_extra)) -> 'firme' -> 0 $$;
create or replace function pg_temp.mesaj(p_link text) returns text language sql as $$
  select 'Bună ziua, sunt {nume_titular} de la MeridianX. Butonul de telefon nu merge. Vedeți aici: ' || p_link || '. Ce ziceți?' $$;

insert into public.prospectare_dispozitive (nume, proprietar, token_hash) values ('robot-fara-coada', 'stefan', repeat('f', 64));
insert into public.prospectare_conturi_whatsapp (id, nume, telefon, limita_zi, activ, ordine, titular)
  values (91, 'Cont test 91', '0799000091', 1, true, 91, 'Ana'), (92, 'Cont test 92', '0799000092', 1, true, 92, 'Dan'), (93, 'Cont oprit', '0799000093', 1, false, 93, null);
insert into public.prospectare_firme (nr, nume, domeniu, telefon, etapa, link_demo, demo_verificat, site_gata_la)
  select n, 'Fără coadă ' || n, 'fara-coada-' || n || '.ro', '0745 000 ' || (n - 890000), 'site_gata', 'https://demo.test/' || n, true, now() - make_interval(days => 890200 - n)
  from generate_series(890101, 890120) n;

-- Cine intră în listă.
update public.prospectare_firme set telefon = '0264 123 456' where nr = 890102;
update public.prospectare_firme set demo_verificat = false where nr = 890103;
update public.prospectare_firme set etapa = 'nu_contacta' where nr = 890104;
update public.prospectare_firme set date_extra = '{"duplicat_de": 890101}' where nr = 890105;
update public.prospectare_firme set date_extra = '{"trimitere_oprita": "site căzut"}' where nr = 890106;
select public.prospectare_tine_deoparte(array[pg_temp.id(890107)], 'rito', 'demo pe Rito, în refacere', 'test') is not null as x \gset
insert into public.prospectare_programari (firma_id, canal, zi, sursa, casuta) values (pg_temp.id(890108), 'email', public.prospectare_azi() + 1, 'manual', 'proba@fara-coada.ro');
update public.prospectare_firme set etapa = 'cercetat', link_demo = null, demo_verificat = false where nr = 890109;
update public.prospectare_firme set email_la = now() - interval '3 days', etapa = 'email_trimis', email = 'a@fara-coada-890110.ro' where nr = 890110;
select pg_temp.verifica(pg_temp.in_lista(890101), 'site gata, mobil, link verificat: în listă');
select pg_temp.verifica(not pg_temp.in_lista(890102), 'număr fix: nu');
select pg_temp.verifica(not pg_temp.in_lista(890103), 'link neverificat: nu');
select pg_temp.verifica(not pg_temp.in_lista(890104), '„Nu contacta”: nu');
select pg_temp.verifica(not pg_temp.in_lista(890105), 'duplicat: nu');
select pg_temp.verifica(not pg_temp.in_lista(890106), 'trimitere oprită: nu');
select pg_temp.verifica(not pg_temp.in_lista(890107), 'ținută deoparte: nu');
select pg_temp.verifica(not pg_temp.in_lista(890108), 'programată pe email: nu');
select pg_temp.verifica(not pg_temp.in_lista(890109), 'fără site: nu');
select pg_temp.verifica(not pg_temp.in_lista(890110), 'a primit email: nu (Ștefan hotărăște)');
update public.prospectare_firme set canal_permis = 'whatsapp', canal_permis_motiv = 'a cerut pe WhatsApp', canal_permis_la = now(), canal_permis_de = 'test' where nr = 890110;
select pg_temp.verifica(pg_temp.in_lista(890110), 'WhatsApp permis din fișă: în listă');
select pg_temp.verifica(exists (select 1 from jsonb_array_elements(public.prospectare_whatsapp_pagina(1) -> 'tinute') x where x ->> 'cod' = 'rito'), 'câte sunt oprite pentru Rito');

-- Ordinea și mărimea paginii.
select pg_temp.verifica(pg_temp.pozitia(890101) < pg_temp.pozitia(890111), 'implicit: cele mai vechi site-uri întâi');
update public.prospectare_setari set whatsapp_ordine = 'noi' where id = 1;
select pg_temp.verifica(pg_temp.pozitia(890101) > pg_temp.pozitia(890111), 'din setare: cele mai noi întâi');
update public.prospectare_setari set whatsapp_ordine = 'vechi' where id = 1;
select pg_temp.verifica(jsonb_array_length(public.prospectare_whatsapp_pagina(3) -> 'firme') = 3 and (public.prospectare_whatsapp_pagina(3) ->> 'total')::integer > 3, 'pagina are limită, totalul e întreg');

-- Mesajul firmei.
select pg_temp.verifica(pg_temp.completeaza(890101, jsonb_build_object('mesaj_whatsapp', pg_temp.mesaj('https://demo.test/890101/'), 'sablon_folosit', 'Primul mesaj', 'site_verificat_la', to_char(now(), 'YYYY-MM-DD')))
  -> 'scrise' = '["mesaj_whatsapp", "sablon_folosit", "site_verificat_la"]', 'mesajul, șablonul și verificarea se scriu');
select pg_temp.verifica((pg_temp.firma(890101)).mesaj_whatsapp = pg_temp.mesaj('{link_demo}'), 'linkul firmei devine {link_demo}');
select pg_temp.verifica(pg_temp.completeaza(890101, jsonb_build_object('mesaj_whatsapp', pg_temp.mesaj('{link_demo}'))) -> 'neschimbate' = '["mesaj_whatsapp"]', 'același mesaj, din nou: neschimbat');
select pg_temp.verifica(pg_temp.completeaza(890111, jsonb_build_object('mesaj_whatsapp', pg_temp.mesaj('https://demo.test/8901115'))) -> 'respinse' ? 'mesaj_whatsapp', 'linkul altei firme: respins, cu motiv');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"mesaj_whatsapp":"Bună ziua, sunt Ștefan. Vedeți aici: {link_demo}"}') -> 'respinse' ->> 'mesaj_whatsapp' like '%{nume_titular}%', 'fără {nume_titular}: respins');
select pg_temp.verifica(pg_temp.completeaza(890111, jsonb_build_object('mesaj_whatsapp', pg_temp.mesaj('{link_demo}') || ' {oras}')) -> 'respinse' ->> 'mesaj_whatsapp' like '%{oras}%', 'variabilă necunoscută: respins');
select pg_temp.verifica((pg_temp.firma(890111)).mesaj_whatsapp is null, 'un mesaj respins nu lasă nimic în urmă');
select pg_temp.verifica((public.prospectare_salveaza_mesaj(pg_temp.id(890101), pg_temp.mesaj('https://demo.test/890101') || ' Mulțumesc!', 'om') ->> 'schimbat')::boolean and (pg_temp.firma(890101)).mesaj_editat, 'omul corectează mesajul');
select pg_temp.verifica(pg_temp.completeaza(890101, jsonb_build_object('mesaj_whatsapp', pg_temp.mesaj('{link_demo}'))) -> 'respinse' ->> 'mesaj_whatsapp' like 'corectat de om%', 'robotul nu trece peste corectura omului');
select pg_temp.verifica(exists (select 1 from public.prospectare_activitate where firma_id = pg_temp.id(890101) and detalii ->> 'mesaj_dinainte' = pg_temp.mesaj('{link_demo}')), 'textul de dinainte rămâne în activitate');
select pg_temp.refuz(format('select public.prospectare_salveaza_mesaj(%L, ''scurt'', ''om'')', pg_temp.id(890101)), 'PR422', 'mesaj prea scurt: refuzat');

-- Celelalte câmpuri de la robot.
select pg_temp.verifica(pg_temp.completeaza(890102, '{"telefon_mobil":"0746 111 222"}') -> 'scrise' = '["telefon_mobil"]' and (pg_temp.firma(890102)).este_mobil
  and (pg_temp.firma(890102)).date_extra ->> 'telefon_fix' = '0264 123 456', 'mobilul înlocuiește fixul, fixul se păstrează');
select pg_temp.verifica(pg_temp.in_lista(890102), 'cu mobil, firma intră în listă');
select pg_temp.verifica(pg_temp.completeaza(890102, '{"telefon_mobil":"0746 111 333"}') -> 'respinse' ? 'telefon_mobil' and (pg_temp.firma(890102)).telefon = '0746 111 222', 'un mobil existent rămâne');
select pg_temp.verifica(pg_temp.completeaza(890102, '{"telefon_mobil":"+40746111222"}') -> 'neschimbate' = '["telefon_mobil"]', 'același mobil, scris altfel: neschimbat');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"email":"Contact@Firma.ro"}') -> 'scrise' = '["email"]' and (pg_temp.firma(890111)).email = 'contact@firma.ro', 'emailul se completează');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"email":"alt@firma.ro"}') -> 'respinse' ? 'email', 'emailul existent rămâne');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"email":"gresit"}') -> 'respinse' ? 'email', 'email greșit: respins');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"problema":"nu are formular","puncte":["unu","doi","trei"]}') -> 'scrise' = '["problema", "puncte"]', 'problema și punctele se completează');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"problema":"alta"}') -> 'respinse' ? 'problema', 'problema existentă rămâne');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"site_verificat_la":"ieri"}') -> 'respinse' ? 'site_verificat_la', 'dată greșită: respinsă');
select pg_temp.verifica(pg_temp.completeaza(890111, '{"site_verificat_la":"2099-01-01"}') -> 'respinse' ? 'site_verificat_la', 'dată în viitor: respinsă');
select pg_temp.verifica((pg_temp.completeaza(899999, '{"email":"a@b.ro"}') -> 'eroare' ->> 'cod') = 'PR404', 'firmă necunoscută: eroare pe rândul ei');
select pg_temp.verifica((pg_temp.firma(890111)).etapa = 'site_gata' and (pg_temp.firma(890111)).link_demo = 'https://demo.test/890111', 'completarea nu atinge etapa și linkul');

-- Captura.
select pg_temp.verifica(public.prospectare_pune_captura(pg_temp.id(890111), 'capturi/x.png') is not null and (pg_temp.firma(890111)).captura_la is not null, 'captura se leagă de firmă');
update public.prospectare_firme set nota = 'x' where nr = 890111;
select pg_temp.verifica((pg_temp.firma(890111)).captura_cale is not null, 'alte modificări nu ating captura');
update public.prospectare_firme set design = 'atelier' where nr = 890111;
select pg_temp.verifica((pg_temp.firma(890111)).captura_cale is null and (pg_temp.firma(890111)).captura_la is null, 'design nou: captura veche nu mai pleacă');

-- Rezervarea scurtă.
select pg_temp.verifica(public.prospectare_whatsapp_rezerva(pg_temp.id(890112), 91::smallint, 'fila-unu-1', 'ana') ? 'expira_la', 'rândul deschis se rezervă');
select pg_temp.refuz(format('select public.prospectare_whatsapp_rezerva(%L, 92::smallint, ''fila-doi-2'', ''dan'')', pg_temp.id(890112)), 'PR409', 'alt om nu-l poate deschide');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 92::smallint, ''fila-doi-2'', ''dan'')', pg_temp.id(890112)), 'PR409', 'alt om nu-l poate trimite');
update public.prospectare_rezervari_whatsapp set expira_la = now() - interval '1 second' where firma_id = pg_temp.id(890112);
select pg_temp.verifica(public.prospectare_whatsapp_rezerva(pg_temp.id(890112), 92::smallint, 'fila-doi-2', 'dan') ? 'expira_la', 'rezervarea expiră singură');
select public.prospectare_whatsapp_elibereaza(pg_temp.id(890112), 'fila-unu-1') is null as x \gset
select pg_temp.verifica(exists (select 1 from public.prospectare_rezervari_whatsapp where firma_id = pg_temp.id(890112)), 'doar cine a deschis rândul îl eliberează');
select public.prospectare_whatsapp_elibereaza(pg_temp.id(890112), 'fila-doi-2') is null as x \gset
select pg_temp.verifica(not exists (select 1 from public.prospectare_rezervari_whatsapp where firma_id = pg_temp.id(890112)), 'rândul închis se eliberează');

-- Trimiterea.
update public.prospectare_canale set activ = true, motiv = null where canal = 'whatsapp';
select pg_temp.verifica((public.prospectare_whatsapp_trimite(pg_temp.id(890101), 91::smallint, 'fila-unu-1', 'ana') ->> 'trimise_azi')::integer = 1, 'trimitere fără programare');
select pg_temp.verifica((pg_temp.firma(890101)).etapa = 'whatsapp_trimis' and (pg_temp.firma(890101)).whatsapp_cont = 91 and not pg_temp.in_lista(890101), 'marcată pe contul ales, dispare din listă');
select pg_temp.verifica((public.prospectare_whatsapp_trimite(pg_temp.id(890111), 91::smallint, 'fila-unu-1', 'ana') ->> 'trimise_azi')::integer = 2, 'fără limită pe cont');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 92::smallint, ''fila-doi-2'', ''dan'')', pg_temp.id(890101)), 'PR409', 'a doua oară: refuzat');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 93::smallint, ''fila-doi-2'', ''dan'')', pg_temp.id(890113)), 'PR422', 'cont dezactivat: refuzat');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 91::smallint, ''fila-unu-1'', ''ana'')', pg_temp.id(890107)), 'PR409', 'ținută deoparte: refuzat');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 91::smallint, ''fila-unu-1'', ''ana'')', pg_temp.id(890106)), 'PR409', 'trimitere oprită: refuzat');
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 91::smallint, ''fila-unu-1'', ''ana'')', pg_temp.id(890108)), 'PR409', 'programată pe email: refuzat');
select pg_temp.verifica((public.prospectare_whatsapp_pagina(1) -> 'trimise_pe_cont' ->> '91')::integer = 2, 'contorul de azi pe cont');
select pg_temp.refuz(format('select public.prospectare_salveaza_mesaj(%L, %L, ''om'')', pg_temp.id(890101), pg_temp.mesaj('{link_demo}')), 'PR409', 'după trimitere, mesajul nu se mai schimbă');

-- Anularea.
select pg_temp.verifica((public.prospectare_whatsapp_retrage(pg_temp.id(890101), 'ana') ->> 'trimise_azi')::integer = 1 and pg_temp.in_lista(890101), 'anulată: înapoi în listă');
select pg_temp.verifica(public.prospectare_whatsapp_trimite(pg_temp.id(890110), 92::smallint, 'fila-doi-2', 'dan') is not null and not pg_temp.in_lista(890110), 'trimisă cu permisiune din fișă');
select pg_temp.verifica(public.prospectare_whatsapp_retrage(pg_temp.id(890110), 'dan') is not null and pg_temp.in_lista(890110), 'anulată: permisiunea se întoarce');
insert into public.prospectare_programari (firma_id, canal, zi, sursa, cont_whatsapp) values (pg_temp.id(890114), 'whatsapp', public.prospectare_azi(), 'manual', 91);
select public.prospectare_whatsapp_trimite(pg_temp.id(890114), 92::smallint, 'fila-doi-2', 'dan') is not null as x \gset
select pg_temp.verifica(not exists (select 1 from public.prospectare_programari where firma_id = pg_temp.id(890114) and stare = 'programata'), 'o programare veche se închide la trimitere');
select public.prospectare_whatsapp_retrage(pg_temp.id(890114), 'dan') is not null as x \gset
select pg_temp.verifica(not exists (select 1 from public.prospectare_programari where firma_id = pg_temp.id(890114) and stare = 'programata'), 'anularea nu redeschide coada');
update public.prospectare_canale set activ = false, motiv = 'test' where canal = 'whatsapp';
select pg_temp.refuz(format('select public.prospectare_whatsapp_trimite(%L, 91::smallint, ''fila-unu-1'', ''ana'')', pg_temp.id(890113)), 'PR409', 'canal suspendat: refuzat');

-- Șabloanele cu nume.
select pg_temp.verifica((select text like '%{nume_titular}%[punct 3]%NU și nu vă mai deranjăm.' from public.prospectare_sabloane where nume = 'Primul mesaj'), '„Primul mesaj” are textul din brief');
select pg_temp.verifica(public.prospectare_salveaza_sablon_nume(null, 'Instalatori', 'Text de probă pentru nișă', 'om') ->> 'nume' = 'Instalatori', 'șablon nou');
select pg_temp.refuz('select public.prospectare_salveaza_sablon_nume(null, ''primul mesaj '', ''Text de probă'', ''om'')', 'PR409', 'același nume: refuzat');
rollback;
