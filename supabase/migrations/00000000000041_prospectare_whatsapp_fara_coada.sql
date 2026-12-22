-- MERIDIAN Prospectare, migrarea 41: trimiterea pe WhatsApp fără coadă.
--
-- 1. Mesajul gata scris al firmei (`mesaj_whatsapp`), șablonul lui, captura demo-ului (în stocare privată)
--    și data la care robotul s-a uitat ultima oară la site-ul vechi (`site_verificat_la`).
-- 2. Șabloanele cu nume (Setări) și setările paginii: deschiderea pe laptop sau telefon, ordinea listei.
-- 3. Trimiterea fără programare: lista comună a firmelor gata de trimis, rezervarea scurtă a rândului deschis,
--    marcarea pe contul ales, contorul de azi (fără limită), anularea în 2 minute.
-- 4. Completarea firmelor deja construite (mesaj, puncte, email…), fără /termina încă o dată.
-- 5. Programările de WhatsApp rămase active se anulează, o singură dată.
--
-- Doar adaugă: funcțiile de dinainte rămân, adminul de dinainte merge neschimbat. Doar cheia de service.
-- Cere migrările 28–40. Se poate rula de mai multe ori.

-- 1. Coloanele firmei ----------------------------------------------------------------------------------------

alter table public.prospectare_firme add column if not exists mesaj_whatsapp text;
alter table public.prospectare_firme add column if not exists mesaj_la timestamptz;
alter table public.prospectare_firme add column if not exists mesaj_de text;
-- Scris sau corectat de om, din fișă: robotul nu-l mai înlocuiește.
alter table public.prospectare_firme add column if not exists mesaj_editat boolean not null default false;
alter table public.prospectare_firme add column if not exists sablon_folosit text;
alter table public.prospectare_firme add column if not exists captura_cale text;
alter table public.prospectare_firme add column if not exists captura_la timestamptz;
alter table public.prospectare_firme add column if not exists site_verificat_la timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prospectare_firme_mesaj') then
    alter table public.prospectare_firme add constraint prospectare_firme_mesaj
      check (mesaj_whatsapp is null or char_length(mesaj_whatsapp) between 20 and 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prospectare_firme_sablon_folosit') then
    alter table public.prospectare_firme add constraint prospectare_firme_sablon_folosit
      check (sablon_folosit is null or char_length(sablon_folosit) between 1 and 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prospectare_firme_captura') then
    alter table public.prospectare_firme add constraint prospectare_firme_captura
      check ((captura_cale is null) = (captura_la is null) and (captura_cale is null or char_length(captura_cale) <= 200));
  end if;
end;
$$;

-- Captura e a unui demo anume: când se schimbă linkul sau designul, cea veche nu se mai trimite.
create or replace function public.prospectare_firme_captura_veche()
returns trigger
language plpgsql
as $$
begin
  if new.captura_la is not distinct from old.captura_la then
    new.captura_cale := null;
    new.captura_la := null;
  end if;
  return new;
end;
$$;
drop trigger if exists prospectare_firme_captura_veche on public.prospectare_firme;
create trigger prospectare_firme_captura_veche
  before update of link_demo, design on public.prospectare_firme
  for each row
  when (old.captura_cale is not null and (new.link_demo is distinct from old.link_demo or new.design is distinct from old.design))
  execute function public.prospectare_firme_captura_veche();

-- Locul capturilor: privat, doar PNG, cel mult 1 MB pe fișier (ruta cere mai puțin).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('prospectare-capturi', 'prospectare-capturi', false, 1048576, array['image/png'])
    on conflict (id) do nothing;
  end if;
end;
$$;

-- 2. Șabloanele cu nume și setările paginii ------------------------------------------------------------------

create table if not exists public.prospectare_sabloane (
  id bigint generated always as identity primary key,
  nume text not null check (char_length(btrim(nume)) between 1 and 100),
  text text not null check (char_length(btrim(text)) between 10 and 2000),
  actualizat_la timestamptz not null default now(),
  actualizat_de text
);
create unique index if not exists prospectare_sabloane_nume on public.prospectare_sabloane (lower(btrim(nume)));
alter table public.prospectare_sabloane enable row level security;
revoke all on public.prospectare_sabloane from anon, authenticated;
grant select, insert, update on public.prospectare_sabloane to service_role;

insert into public.prospectare_sabloane (nume, text)
select 'Primul mesaj', $sablon$Bună ziua, sunt {nume_titular} de la MeridianX. [o propoziție completă despre problema de pe site-ul vechi]

Am pregătit o variantă nouă a site-ului, pe care o puteți vedea aici: {link_demo}

Pe scurt, ce am schimbat:
- [punct 1]
- [punct 2]
- [punct 3]

Spuneți-mi ce părere aveți și, dacă vă place, vă explic pașii ca s-o punem online. Dacă nu vă interesează, scrieți NU și nu vă mai deranjăm.$sablon$
where not exists (select 1 from public.prospectare_sabloane where lower(btrim(nume)) = 'primul mesaj');

alter table public.prospectare_setari add column if not exists whatsapp_deschide text not null default 'laptop';
alter table public.prospectare_setari add column if not exists whatsapp_ordine text not null default 'vechi';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prospectare_setari_whatsapp') then
    alter table public.prospectare_setari add constraint prospectare_setari_whatsapp
      check (whatsapp_deschide in ('laptop', 'telefon') and whatsapp_ordine in ('vechi', 'noi'));
  end if;
end;
$$;

create or replace function public.prospectare_salveaza_sablon_nume(p_id bigint, p_nume text, p_text text, p_autor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.prospectare_sabloane%rowtype;
begin
  if char_length(btrim(coalesce(p_nume, ''))) not between 1 and 100 then
    raise exception 'Numele șablonului: între 1 și 100 de caractere.' using errcode = 'PR422';
  end if;
  if char_length(btrim(coalesce(p_text, ''))) not between 10 and 2000 then
    raise exception 'Textul șablonului: între 10 și 2000 de caractere.' using errcode = 'PR422';
  end if;
  if exists (select 1 from public.prospectare_sabloane where lower(btrim(nume)) = lower(btrim(p_nume)) and id is distinct from p_id) then
    raise exception 'Există deja un șablon „%”.', btrim(p_nume) using errcode = 'PR409';
  end if;
  if p_id is null then
    insert into public.prospectare_sabloane (nume, text, actualizat_de) values (btrim(p_nume), btrim(p_text), p_autor) returning * into s;
  else
    update public.prospectare_sabloane set nume = btrim(p_nume), text = btrim(p_text), actualizat_la = now(), actualizat_de = p_autor
      where id = p_id returning * into s;
    if not found then
      raise exception 'Șablonul nu mai există.' using errcode = 'PR404';
    end if;
  end if;
  return to_jsonb(s);
end;
$$;

-- 3. Mesajul firmei ------------------------------------------------------------------------------------------

-- Mesajul pregătit pentru păstrare: linkul firmei devine {link_demo} (rămâne mereu cel de acum), iar titularul
-- rămâne {nume_titular}, pus la trimitere după contul ales. Ce nu se poate trimite se refuză, cu motiv.
create or replace function public.prospectare_mesaj_curat(p_mesaj text, p_link text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := btrim(regexp_replace(replace(coalesce(p_mesaj, ''), E'\r', ''), E'\n{3,}', E'\n\n', 'g'));
  v_baza text := regexp_replace(coalesce(p_link, ''), '/+$', '');
  v_necunoscut text;
begin
  if v_baza <> '' then
    -- Doar linkul întreg: „https://x.ro/demo” nu se taie din „https://x.ro/demo-2”.
    v := regexp_replace(v, regexp_replace(v_baza, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '/?(?![[:alnum:]/_%?#=&-]|\.[[:alnum:]])', '{link_demo}', 'g');
  end if;
  if char_length(v) not between 20 and 2000 then
    raise exception 'Mesajul: între 20 și 2000 de caractere.' using errcode = 'PR422';
  end if;
  v_necunoscut := (select m[1] from regexp_matches(v, '\{([^{}]*)\}', 'g') m where m[1] not in ('nume_titular', 'link_demo') limit 1);
  if v_necunoscut is not null then
    raise exception 'Mesajul are o variabilă necunoscută: {%}. Merg doar {nume_titular} și {link_demo}.', left(v_necunoscut, 40) using errcode = 'PR422';
  end if;
  if position('{nume_titular}' in v) = 0 then
    raise exception 'Din mesaj lipsește {nume_titular} (numele se pune la trimitere, după cont).' using errcode = 'PR422';
  end if;
  if position('{link_demo}' in v) = 0 then
    raise exception 'Din mesaj lipsește linkul demo al firmei ({link_demo}).' using errcode = 'PR422';
  end if;
  return v;
end;
$$;

-- Fișa firmei: omul scrie sau corectează mesajul. Gol = fără mesaj propriu (pleacă șablonul din Setări).
create or replace function public.prospectare_salveaza_mesaj(p_firma uuid, p_mesaj text, p_autor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.prospectare_firme%rowtype;
  v text;
  v_autor text := coalesce(nullif(btrim(p_autor), ''), 'admin');
begin
  select * into f from public.prospectare_firme where id = p_firma for update;
  if not found then
    raise exception 'Firma nu există.' using errcode = 'PR404';
  end if;
  if f.whatsapp_la is not null then
    raise exception 'Firma #% a primit deja WhatsApp: mesajul nu se mai schimbă.', f.nr using errcode = 'PR409';
  end if;
  v := case when nullif(btrim(p_mesaj), '') is null then null else public.prospectare_mesaj_curat(p_mesaj, f.link_demo) end;
  if v is not distinct from f.mesaj_whatsapp then
    return jsonb_build_object('nr', f.nr, 'mesaj', v, 'schimbat', false);
  end if;
  perform set_config('prospectare.autor', v_autor, true);
  update public.prospectare_firme
    set mesaj_whatsapp = v, mesaj_la = now(), mesaj_de = left(v_autor, 200), mesaj_editat = v is not null
    where id = f.id;
  -- Textul de dinainte rămâne în activitate.
  perform public.prospectare_noteaza(f.id, 'nota', 'whatsapp', jsonb_strip_nulls(jsonb_build_object(
    'text', case when v is null then 'Mesajul WhatsApp șters: pleacă șablonul din Setări' else 'Mesajul WhatsApp corectat' end,
    'mesaj_dinainte', f.mesaj_whatsapp)));
  return jsonb_build_object('nr', f.nr, 'mesaj', v, 'schimbat', true);
end;
$$;

-- 4. Completarea firmelor construite (robotul) ---------------------------------------------------------------

-- Pe fiecare firmă (firma_id, domeniu sau nr), doar câmpurile trimise: mesaj_whatsapp, sablon_folosit,
-- site_verificat_la, problema, puncte, email, telefon_mobil. Etapa, linkul și canalele nu se ating.
-- Fiecare câmp apare în răspuns: în `scrise`, în `neschimbate` sau în `respinse`, cu motivul.
create or replace function public.prospectare_completeaza_lot(p_dispozitiv uuid, p_firme jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nume text;
  e jsonb;
  v_i integer := 0;
  f public.prospectare_firme%rowtype;
  n public.prospectare_firme%rowtype;
  v_scrise text[];
  v_la_fel text[];
  v_respinse jsonb;
  v_rez jsonb := '[]'::jsonb;
  v_ok integer := 0;
  v text;
  j jsonb;
  v_la timestamptz;
  v_mesaj text;
  v_cod text;
begin
  select nume into v_nume from public.prospectare_dispozitive where id = p_dispozitiv and activ;
  if not found then
    raise exception 'Robotul nu există sau e dezactivat.' using errcode = 'PR401';
  end if;
  if jsonb_typeof(p_firme) <> 'array' or jsonb_array_length(p_firme) = 0 or jsonb_array_length(p_firme) > 100 then
    raise exception 'Trimite între 1 și 100 de firme, ca listă.' using errcode = 'PR422';
  end if;
  perform set_config('prospectare.autor', v_nume, true);
  perform 1 from public.prospectare_firme x
    where x.id in (select public.prospectare_firma_din(el) from jsonb_array_elements(p_firme) el)
    order by x.id for update;

  for e in select value from jsonb_array_elements(p_firme) loop
    v_i := v_i + 1;
    begin
      select * into f from public.prospectare_firme where id = public.prospectare_firma_din(e);
      if not found then
        raise exception 'Firma nu există: %.', coalesce(e ->> 'firma_id', e ->> 'domeniu', '#' || (e ->> 'nr'), '(fără firma_id, domeniu sau nr)') using errcode = 'PR404';
      end if;
      n := f;
      v_scrise := '{}';
      v_la_fel := '{}';
      v_respinse := '{}'::jsonb;

      if e ? 'mesaj_whatsapp' then
        begin
          if jsonb_typeof(e -> 'mesaj_whatsapp') <> 'string' then
            raise exception 'trebuie să fie text' using errcode = 'PR422';
          end if;
          v := public.prospectare_mesaj_curat(e ->> 'mesaj_whatsapp', f.link_demo);
          if v = f.mesaj_whatsapp then
            v_la_fel := v_la_fel || 'mesaj_whatsapp'::text;
          elsif f.whatsapp_la is not null then
            v_respinse := v_respinse || jsonb_build_object('mesaj_whatsapp', 'firma a primit deja WhatsApp');
          elsif f.mesaj_editat then
            v_respinse := v_respinse || jsonb_build_object('mesaj_whatsapp', 'corectat de om în admin: rămâne al lui');
          else
            n.mesaj_whatsapp := v; n.mesaj_la := now(); n.mesaj_de := v_nume;
            v_scrise := v_scrise || 'mesaj_whatsapp'::text;
          end if;
        exception when sqlstate 'PR422' then
          get stacked diagnostics v_mesaj = message_text;
          v_respinse := v_respinse || jsonb_build_object('mesaj_whatsapp', v_mesaj);
        end;
      end if;

      if e ? 'sablon_folosit' then
        v := nullif(btrim(coalesce(e ->> 'sablon_folosit', '')), '');
        if v is null or char_length(v) > 100 or jsonb_typeof(e -> 'sablon_folosit') <> 'string' then
          v_respinse := v_respinse || jsonb_build_object('sablon_folosit', 'numele șablonului: text, cel mult 100 de caractere');
        elsif v_respinse ? 'mesaj_whatsapp' then
          v_respinse := v_respinse || jsonb_build_object('sablon_folosit', 'mesajul lui n-a fost primit');
        elsif v = f.sablon_folosit then
          v_la_fel := v_la_fel || 'sablon_folosit'::text;
        else
          n.sablon_folosit := v;
          v_scrise := v_scrise || 'sablon_folosit'::text;
        end if;
      end if;

      if e ? 'site_verificat_la' then
        v_la := null;
        begin
          -- O zi simplă înseamnă ora 12, ora României.
          v := btrim(coalesce(e ->> 'site_verificat_la', ''));
          if v ~ '^\d{4}-\d{2}-\d{2}$' then
            v_la := (v::date + time '12:00') at time zone 'Europe/Bucharest';
            if v::date = public.prospectare_azi() then v_la := least(v_la, now()); end if;
          elsif v ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}' then
            v_la := v::timestamptz;
          end if;
        exception when others then
          v_la := null;
        end;
        if v_la is null then
          v_respinse := v_respinse || jsonb_build_object('site_verificat_la', 'o dată, ex. 2026-12-22 sau 2026-12-22T10:30:00+02:00');
        elsif v_la > now() + interval '10 minutes' then
          v_respinse := v_respinse || jsonb_build_object('site_verificat_la', 'e în viitor');
        elsif v_la = f.site_verificat_la then
          v_la_fel := v_la_fel || 'site_verificat_la'::text;
        elsif v_la < f.site_verificat_la then
          v_respinse := v_respinse || jsonb_build_object('site_verificat_la', 'firma are deja o verificare mai nouă');
        else
          n.site_verificat_la := v_la;
          v_scrise := v_scrise || 'site_verificat_la'::text;
        end if;
      end if;

      -- Problema și punctele se completează unde lipsesc.
      if e ? 'problema' then
        v := nullif(btrim(regexp_replace(coalesce(e ->> 'problema', ''), '\s+', ' ', 'g')), '');
        if v is null or char_length(v) > 500 or jsonb_typeof(e -> 'problema') <> 'string' then
          v_respinse := v_respinse || jsonb_build_object('problema', 'text, cel mult 500 de caractere');
        elsif v = f.date_extra ->> 'problema' then
          v_la_fel := v_la_fel || 'problema'::text;
        elsif nullif(btrim(coalesce(f.date_extra ->> 'problema', '')), '') is not null then
          v_respinse := v_respinse || jsonb_build_object('problema', 'firma are deja una');
        else
          n.date_extra := n.date_extra || jsonb_build_object('problema', v);
          v_scrise := v_scrise || 'problema'::text;
        end if;
      end if;
      if e ? 'puncte' then
        j := public.prospectare_puncte(e -> 'puncte');
        if j is null then
          v_respinse := v_respinse || jsonb_build_object('puncte', 'o listă de 2–3 rânduri');
        elsif j = f.date_extra -> 'puncte' then
          v_la_fel := v_la_fel || 'puncte'::text;
        elsif public.prospectare_puncte(f.date_extra -> 'puncte') is not null then
          v_respinse := v_respinse || jsonb_build_object('puncte', 'firma le are deja');
        else
          n.date_extra := n.date_extra || jsonb_build_object('puncte', j);
          v_scrise := v_scrise || 'puncte'::text;
        end if;
      end if;

      if e ? 'email' then
        v := nullif(lower(btrim(coalesce(e ->> 'email', ''))), '');
        if v is null or char_length(v) > 320 or v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
          v_respinse := v_respinse || jsonb_build_object('email', 'adresa nu e validă');
        elsif v = f.email then
          v_la_fel := v_la_fel || 'email'::text;
        elsif f.email is not null then
          v_respinse := v_respinse || jsonb_build_object('email', 'firma are deja alt email');
        else
          n.email := v;
          v_scrise := v_scrise || 'email'::text;
        end if;
      end if;

      -- Un mobil existent rămâne; un fix se înlocuiește cu mobilul și se păstrează la „telefon_fix”.
      if e ? 'telefon_mobil' then
        v := nullif(btrim(coalesce(e ->> 'telefon_mobil', '')), '');
        if v is null or char_length(v) > 40 or not public.prospectare_e_mobil(v) then
          v_respinse := v_respinse || jsonb_build_object('telefon_mobil', 'nu e un mobil românesc');
        elsif right(regexp_replace(v, '\D', '', 'g'), 9) = right(regexp_replace(coalesce(f.telefon, ''), '\D', '', 'g'), 9) then
          v_la_fel := v_la_fel || 'telefon_mobil'::text;
        elsif f.este_mobil then
          v_respinse := v_respinse || jsonb_build_object('telefon_mobil', 'firma are deja alt mobil');
        else
          n.telefon := v;
          n.telefon_gresit := false;
          if f.telefon is not null then
            n.date_extra := n.date_extra || jsonb_build_object('telefon_fix', f.telefon);
          end if;
          v_scrise := v_scrise || 'telefon_mobil'::text;
        end if;
      end if;

      if cardinality(v_scrise) > 0 then
        perform set_config('prospectare.motiv', 'Completare de la robot', true);
        update public.prospectare_firme
          set mesaj_whatsapp = n.mesaj_whatsapp, mesaj_la = n.mesaj_la, mesaj_de = n.mesaj_de, sablon_folosit = n.sablon_folosit,
              site_verificat_la = n.site_verificat_la, date_extra = n.date_extra, email = n.email,
              telefon = n.telefon, telefon_gresit = n.telefon_gresit
          where id = f.id;
        if v_scrise && array['mesaj_whatsapp', 'email', 'telefon_mobil'] then
          perform public.prospectare_noteaza(f.id, 'nota', null, jsonb_build_object('text', 'Completată de robot: ' || array_to_string(v_scrise, ', ')));
        end if;
      end if;
      v_ok := v_ok + 1;
      v_rez := v_rez || jsonb_build_object('index', v_i, 'firma_id', f.id, 'nr', f.nr, 'scrise', to_jsonb(v_scrise),
        'neschimbate', to_jsonb(v_la_fel), 'respinse', v_respinse);
    exception when others then
      get stacked diagnostics v_cod = returned_sqlstate, v_mesaj = message_text;
      v_rez := v_rez || jsonb_build_object('index', v_i, 'firma_id', e ->> 'firma_id', 'domeniu', e ->> 'domeniu', 'nr', e -> 'nr',
        'eroare', jsonb_build_object('cod', v_cod, 'mesaj', v_mesaj));
    end;
  end loop;
  return jsonb_build_object('completate', v_ok, 'erori', jsonb_array_length(v_rez) - v_ok, 'firme', v_rez);
end;
$$;

-- Captura e deja în stocare: firma o arată de acum. Întoarce data ei.
create or replace function public.prospectare_pune_captura(p_firma uuid, p_cale text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_la timestamptz := clock_timestamp();
begin
  update public.prospectare_firme set captura_cale = p_cale, captura_la = v_la where id = p_firma;
  if not found then
    raise exception 'Firma nu există.' using errcode = 'PR404';
  end if;
  return v_la;
end;
$$;

-- 5. Lista de trimis -----------------------------------------------------------------------------------------

-- Rândul deschis pentru trimitere: câteva minute doar al celui care l-a deschis (`cheie` = fila lui).
create table if not exists public.prospectare_rezervari_whatsapp (
  firma_id uuid primary key references public.prospectare_firme (id) on delete cascade,
  cont smallint not null references public.prospectare_conturi_whatsapp (id),
  cheie text not null check (char_length(cheie) between 8 and 80),
  autor text not null check (char_length(autor) <= 200),
  expira_la timestamptz not null
);
create index if not exists prospectare_rezervari_whatsapp_expira on public.prospectare_rezervari_whatsapp (expira_la);
alter table public.prospectare_rezervari_whatsapp enable row level security;
revoke all on public.prospectare_rezervari_whatsapp from anon, authenticated;
grant select, insert, update, delete on public.prospectare_rezervari_whatsapp to service_role;

-- Gata de trimis: etapa „site gata” (sau WhatsApp permis de un admin din fișă), regulile canalului (mobil valid,
-- link verificat, netrimisă, nici „Nu contacta”, nici duplicat, neținută deoparte), fără trimiterea oprită și
-- neprogramată pe alt canal.
create or replace function public.prospectare_de_trimis_whatsapp(f public.prospectare_firme)
returns boolean
language sql
stable
set search_path = public
as $$
  select f.whatsapp_la is null
    and (f.etapa = 'site_gata' or coalesce(f.canal_permis = 'whatsapp', false))
    and coalesce(nullif(f.date_extra ->> 'trimitere_oprita', ''), 'false') = 'false'
    and public.prospectare_poate_canal(f, 'whatsapp')
    and not exists (select 1 from public.prospectare_programari p where p.firma_id = f.id and p.stare = 'programata' and p.canal <> 'whatsapp')
$$;

create or replace function public.prospectare_whatsapp_pagina(p_limit integer default 60)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with setare as (
    select whatsapp_ordine as ordine from public.prospectare_setari where id = 1
  ), gata as materialized (
    select f.*,
      row_number() over (order by
        case when (select ordine from setare) = 'noi' then f.site_gata_la end desc nulls last,
        case when (select ordine from setare) is distinct from 'noi' then f.site_gata_la end asc nulls last,
        f.nr) as poz
    from public.prospectare_firme f
    where f.whatsapp_la is null and f.link_demo is not null and public.prospectare_de_trimis_whatsapp(f)
  ), trimise as materialized (
    select id, nr, nume, oras, telefon, whatsapp_la, whatsapp_cont from public.prospectare_firme
    where whatsapp_la >= public.prospectare_inceput_azi()
  )
  select jsonb_build_object(
    'total', (select count(*) from gata),
    'fara_mesaj', (select count(*) from gata where mesaj_whatsapp is null),
    'fara_captura', (select count(*) from gata where captura_cale is null),
    'verificate_demult', (select count(*) from gata where site_verificat_la < now() - interval '30 days'),
    'firme', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'nr', g.nr, 'nume', g.nume, 'oras', g.oras, 'nisa', g.nisa, 'telefon', g.telefon, 'link_demo', g.link_demo,
        'persoana_contact', g.persoana_contact, 'mesaj_whatsapp', g.mesaj_whatsapp,
        'date_extra', jsonb_strip_nulls(jsonb_build_object('problema', g.date_extra -> 'problema', 'puncte', g.date_extra -> 'puncte')),
        'captura_la', g.captura_la, 'site_gata_la', g.site_gata_la, 'site_verificat_la', g.site_verificat_la,
        'rezervare', (select jsonb_build_object('cont', r.cont, 'cheie', r.cheie, 'expira_la', r.expira_la)
          from public.prospectare_rezervari_whatsapp r where r.firma_id = g.id and r.expira_la > now())
      ) order by g.poz) from gata g where g.poz <= greatest(1, least(coalesce(p_limit, 60), 2000))), '[]'::jsonb),
    'trimise_pe_cont', coalesce((select jsonb_object_agg(x.cont, x.n) from (
        select whatsapp_cont::text as cont, count(*) as n from trimise where whatsapp_cont is not null group by 1) x), '{}'::jsonb),
    'trimise', coalesce((select jsonb_agg(to_jsonb(t) order by t.whatsapp_la desc) from (
        select * from trimise order by whatsapp_la desc limit 100) t), '[]'::jsonb),
    'tinute', coalesce((select jsonb_agg(jsonb_build_object('cod', x.cod, 'motiv', x.motiv, 'n', x.n) order by x.n desc, x.cod) from (
        select tinuta_cod as cod, min(tinuta_motiv) as motiv, count(*) as n from public.prospectare_firme
        where tinuta_cod is not null and whatsapp_la is null group by tinuta_cod) x), '[]'::jsonb),
    'pe_alt_canal', (select count(*) from public.prospectare_programari p join public.prospectare_firme f on f.id = p.firma_id
      where p.stare = 'programata' and p.canal = 'email' and f.etapa = 'site_gata' and f.este_mobil and f.whatsapp_la is null and f.tinuta_cod is null)
  )
$$;

-- Deschiderea unui rând: 5 minute, prelungite la fiecare cerere a aceluiași om. Alt om primește refuzul.
create or replace function public.prospectare_whatsapp_rezerva(p_firma uuid, p_cont smallint, p_cheie text, p_autor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.prospectare_firme%rowtype;
  r public.prospectare_rezervari_whatsapp%rowtype;
begin
  delete from public.prospectare_rezervari_whatsapp where expira_la <= now();
  select * into f from public.prospectare_firme where id = p_firma for update;
  if not found then
    raise exception 'Firma nu există.' using errcode = 'PR404';
  end if;
  if not public.prospectare_de_trimis_whatsapp(f) then
    raise exception 'Firma #% nu mai e în lista de trimis.', f.nr using errcode = 'PR409';
  end if;
  if not exists (select 1 from public.prospectare_conturi_whatsapp where id = p_cont and activ) then
    raise exception 'Alege un cont activ din Setări.' using errcode = 'PR422';
  end if;
  select * into r from public.prospectare_rezervari_whatsapp where firma_id = f.id;
  if found and r.cheie <> p_cheie then
    raise exception 'Firma #% e deschisă acum pe %.', f.nr,
      (select nume from public.prospectare_conturi_whatsapp where id = r.cont) using errcode = 'PR409';
  end if;
  insert into public.prospectare_rezervari_whatsapp (firma_id, cont, cheie, autor, expira_la)
    values (f.id, p_cont, p_cheie, left(coalesce(nullif(btrim(p_autor), ''), 'admin'), 200), now() + interval '5 minutes')
    on conflict (firma_id) do update set cont = excluded.cont, autor = excluded.autor, expira_la = excluded.expira_la
    returning * into r;
  return jsonb_build_object('nr', f.nr, 'expira_la', r.expira_la);
end;
$$;

create or replace function public.prospectare_whatsapp_elibereaza(p_firma uuid, p_cheie text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.prospectare_rezervari_whatsapp where firma_id = p_firma and cheie = p_cheie
$$;

-- „Trimite”: marchează firma pe contul ales. Nu cere programare și n-are limită; verifică doar că firma e încă de trimis.
create or replace function public.prospectare_whatsapp_trimite(p_firma uuid, p_cont smallint, p_cheie text, p_autor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.prospectare_firme%rowtype;
  k public.prospectare_conturi_whatsapp%rowtype;
  r public.prospectare_rezervari_whatsapp%rowtype;
  v_trimise integer;
  v_autor text := coalesce(nullif(btrim(p_autor), ''), 'admin');
begin
  if not public.prospectare_canal_activ('whatsapp') then
    raise exception '%: nu se trimite.', public.prospectare_canal_suspendat_text('whatsapp') using errcode = 'PR409';
  end if;
  select * into f from public.prospectare_firme where id = p_firma for update;
  if not found then
    raise exception 'Firma nu există.' using errcode = 'PR404';
  end if;
  if f.whatsapp_la is not null then
    raise exception 'Firma #% a primit deja WhatsApp (%, contul %): nu-i trimite încă o dată.', f.nr,
      to_char(f.whatsapp_la at time zone 'Europe/Bucharest', 'DD.MM HH24:MI'), coalesce(f.whatsapp_cont::text, '—') using errcode = 'PR409';
  end if;
  if not public.prospectare_de_trimis_whatsapp(f) then
    raise exception 'Firma #% nu mai e de trimis: %.', f.nr, coalesce(public.prospectare_motiv_canal(f, 'whatsapp'),
      case when f.etapa <> 'site_gata' then format('etapa „%s”', f.etapa)
        when coalesce(nullif(f.date_extra ->> 'trimitere_oprita', ''), 'false') <> 'false' then 'trimiterea e oprită'
        else 'e programată pe alt canal' end) using errcode = 'PR409';
  end if;
  select * into k from public.prospectare_conturi_whatsapp where id = p_cont;
  if not found or not k.activ then
    raise exception 'Alege un cont activ din Setări.' using errcode = 'PR422';
  end if;
  select * into r from public.prospectare_rezervari_whatsapp where firma_id = f.id and expira_la > now() and cheie is distinct from p_cheie;
  if found then
    raise exception 'Firma #% e deschisă acum pe %.', f.nr,
      (select nume from public.prospectare_conturi_whatsapp where id = r.cont) using errcode = 'PR409';
  end if;

  delete from public.prospectare_rezervari_whatsapp where firma_id = f.id;
  -- O programare rămasă de la adminul de dinainte se închide odată cu trimiterea.
  update public.prospectare_programari set stare = 'folosita', inchis_la = now(), cont_whatsapp = k.id, motiv = left('trimis de ' || v_autor, 500)
    where firma_id = f.id and canal = 'whatsapp' and stare = 'programata';
  perform set_config('prospectare.autor', v_autor, true);
  perform set_config('prospectare.motiv', format('WhatsApp de pe %s (%s)', k.nume, k.telefon), true);
  update public.prospectare_firme
    set whatsapp_la = now(), whatsapp_cont = k.id,
        etapa = case when etapa in ('site_gata', 'email_trimis') then 'whatsapp_trimis' else etapa end
    where id = f.id;
  perform public.prospectare_noteaza(f.id, 'whatsapp', 'whatsapp', jsonb_strip_nulls(jsonb_build_object('cont', k.id, 'cont_nume', k.nume,
    'titular', k.titular, 'trimis_de', v_autor, 'mesaj', case when f.mesaj_whatsapp is null then 'șablonul din Setări' else 'al firmei' end,
    'permis_motiv', case when f.canal_permis = 'whatsapp' then coalesce(f.canal_permis_motiv, 'permis din fișă') end)));
  select count(*) into v_trimise from public.prospectare_firme
    where whatsapp_cont = k.id and whatsapp_la >= public.prospectare_inceput_azi();
  return jsonb_build_object('nr', f.nr, 'cont', k.id, 'cont_nume', k.nume, 'trimise_azi', v_trimise);
end;
$$;

-- „Anulează” (2 minute): firma se întoarce în listă, cu permisiunea din fișă dacă de acolo venea.
create or replace function public.prospectare_whatsapp_retrage(p_firma uuid, p_autor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
  v_permis text;
begin
  v := public.prospectare_whatsapp_anuleaza(p_firma, p_autor);
  -- Fără coadă: programarea redeschisă de anulare n-are ce aștepta.
  update public.prospectare_programari set stare = 'anulata', inchis_la = now(), motiv = 'trimiterea a fost anulată'
    where firma_id = p_firma and canal = 'whatsapp' and stare = 'programata';
  select detalii ->> 'permis_motiv' into v_permis from public.prospectare_activitate
    where firma_id = p_firma and tip = 'whatsapp' and detalii ? 'trimis_de' order by la desc, id desc limit 1;
  if v_permis is not null then
    update public.prospectare_firme
      set canal_permis = 'whatsapp', canal_permis_motiv = left(v_permis, 500), canal_permis_la = now(),
          canal_permis_de = coalesce(nullif(btrim(p_autor), ''), 'admin')
      where id = p_firma and canal_permis is distinct from 'whatsapp';
  end if;
  return v - 'reprogramata';
end;
$$;

-- 6. Coada veche se golește, o singură dată --------------------------------------------------------------------

alter table public.prospectare_setari add column if not exists coada_whatsapp_golita_la timestamptz;
do $$
begin
  if exists (select 1 from public.prospectare_setari where id = 1 and coada_whatsapp_golita_la is null) then
    update public.prospectare_programari
      set stare = 'anulata', inchis_la = now(), motiv = 'coada de WhatsApp nu mai există'
      where canal = 'whatsapp' and stare = 'programata';
    update public.prospectare_setari set coada_whatsapp_golita_la = now() where id = 1;
  end if;
end;
$$;

-- 7. Drepturi ------------------------------------------------------------------------------------------------

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.prospectare_firme_captura_veche()',
    'public.prospectare_salveaza_sablon_nume(bigint, text, text, text)',
    'public.prospectare_mesaj_curat(text, text)',
    'public.prospectare_salveaza_mesaj(uuid, text, text)',
    'public.prospectare_completeaza_lot(uuid, jsonb)',
    'public.prospectare_pune_captura(uuid, text)',
    'public.prospectare_de_trimis_whatsapp(public.prospectare_firme)',
    'public.prospectare_whatsapp_pagina(integer)',
    'public.prospectare_whatsapp_rezerva(uuid, smallint, text, text)',
    'public.prospectare_whatsapp_elibereaza(uuid, text)',
    'public.prospectare_whatsapp_trimite(uuid, smallint, text, text)',
    'public.prospectare_whatsapp_retrage(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', fn);
    execute format('revoke all on function %s from anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;

-- PostgREST vede funcțiile și coloanele noi imediat.
notify pgrst, 'reload schema';

-- Verificarea (toate rândurile trebuie să fie `true`).
select 'coloanele noi ale firmei' as verificare,
  (select count(*) = 8 from information_schema.columns where table_schema = 'public' and table_name = 'prospectare_firme'
    and column_name in ('mesaj_whatsapp', 'mesaj_la', 'mesaj_de', 'mesaj_editat', 'sablon_folosit', 'captura_cale', 'captura_la', 'site_verificat_la')) as ok
union all
select 'șablonul „Primul mesaj”', exists (select 1 from public.prospectare_sabloane where nume = 'Primul mesaj')
union all
select 'locul capturilor e privat', case when to_regclass('storage.buckets') is null then true
  else (xpath('/row/ok/text()', query_to_xml('select (not public) as ok from storage.buckets where id = ''prospectare-capturi''', true, true, '')))[1]::text = 'true' end
union all
select 'coada de WhatsApp e goală', (select coada_whatsapp_golita_la is not null from public.prospectare_setari where id = 1)
union all
select 'funcțiile noi doar pentru cheia de service',
  not has_function_privilege('authenticated', 'public.prospectare_whatsapp_trimite(uuid, smallint, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.prospectare_whatsapp_pagina(integer)', 'execute')
  and not has_table_privilege('authenticated', 'public.prospectare_sabloane', 'select')
  and has_function_privilege('service_role', 'public.prospectare_completeaza_lot(uuid, jsonb)', 'execute');
