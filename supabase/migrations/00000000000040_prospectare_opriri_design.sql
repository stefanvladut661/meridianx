-- MERIDIAN Prospectare, migrarea 40: firmele ținute deoparte și designul demo-ului.
--
-- 1. O firmă se poate ține deoparte din trimiterea pe WhatsApp, cu motiv, fără să fie marcată trimisă
--    (`tinuta_cod`, `tinuta_motiv`). Cât e oprită, nu se distribuie și nu se trimite pe WhatsApp.
-- 2. `design`: designul demo-ului, primit de la roboți prin /termina.
-- 3. Oprirea cu codul „rito” se ridică singură când /termina aduce un design care nu începe cu „rito-”,
--    cu link verificat. Celelalte opriri le ridică doar omul.
--
-- Doar adaugă: adminul de dinainte merge neschimbat. Doar cheia de service. Cere migrările 28–39.
-- Se poate rula de mai multe ori.

-- 1. Coloanele ----------------------------------------------------------------------------------------------

alter table public.prospectare_firme add column if not exists design text;
alter table public.prospectare_firme add column if not exists tinuta_cod text;
alter table public.prospectare_firme add column if not exists tinuta_motiv text;
alter table public.prospectare_firme add column if not exists tinuta_la timestamptz;
alter table public.prospectare_firme add column if not exists tinuta_de text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prospectare_firme_design') then
    alter table public.prospectare_firme add constraint prospectare_firme_design check (design is null or design ~ '^[a-z0-9][a-z0-9._-]{0,59}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prospectare_firme_tinuta') then
    alter table public.prospectare_firme add constraint prospectare_firme_tinuta check (
      (tinuta_cod is null and tinuta_motiv is null and tinuta_la is null and tinuta_de is null)
      or (tinuta_cod ~ '^[a-z0-9_]{1,40}$' and tinuta_motiv is not null and char_length(tinuta_motiv) between 1 and 300
          and tinuta_la is not null and tinuta_de is not null and char_length(tinuta_de) between 1 and 200));
  end if;
end;
$$;
create index if not exists prospectare_firme_tinuta_idx on public.prospectare_firme (tinuta_cod) where tinuta_cod is not null;

-- 2. Oprirea și ridicarea ei ------------------------------------------------------------------------------

-- O firmă are o singură oprire: cea existentă rămâne. Cele trimise deja pe WhatsApp se sar. Programările active
-- de WhatsApp ale firmelor oprite se anulează. Întoarce câte firme s-au oprit acum.
create or replace function public.prospectare_tine_deoparte(p_firme uuid[], p_cod text, p_motiv text, p_autor text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_autor text := coalesce(nullif(btrim(p_autor), ''), 'admin');
  v_id uuid;
  v_n integer := 0;
begin
  if coalesce(p_cod, '') !~ '^[a-z0-9_]{1,40}$' or nullif(btrim(p_motiv), '') is null or char_length(btrim(p_motiv)) > 300 then
    raise exception 'Oprirea are nevoie de un cod și de un motiv (cel mult 300 de caractere).' using errcode = 'PR422';
  end if;
  perform set_config('prospectare.autor', v_autor, true);
  for v_id in
    select id from public.prospectare_firme
      where id = any(p_firme) and tinuta_cod is null and whatsapp_la is null
      order by id for update
  loop
    update public.prospectare_firme
      set tinuta_cod = p_cod, tinuta_motiv = btrim(p_motiv), tinuta_la = now(), tinuta_de = v_autor
      where id = v_id;
    update public.prospectare_programari
      set stare = 'anulata', inchis_la = now(), motiv = left('ținută deoparte: ' || btrim(p_motiv), 500)
      where firma_id = v_id and canal = 'whatsapp' and stare = 'programata';
    perform public.prospectare_noteaza(v_id, 'nota', 'whatsapp',
      jsonb_build_object('text', 'Ținută deoparte din trimitere: ' || btrim(p_motiv), 'oprire', p_cod));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- p_cod: ridică doar oprirea cu acest cod (null = oricare). False dacă nu era oprită așa.
create or replace function public.prospectare_ridica_oprirea(p_firma uuid, p_cod text, p_autor text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motiv text;
  v_cod text;
begin
  select tinuta_cod, tinuta_motiv into v_cod, v_motiv from public.prospectare_firme where id = p_firma for update;
  if v_cod is null or (p_cod is not null and v_cod <> p_cod) then
    return false;
  end if;
  update public.prospectare_firme
    set tinuta_cod = null, tinuta_motiv = null, tinuta_la = null, tinuta_de = null
    where id = p_firma;
  perform set_config('prospectare.autor', coalesce(nullif(btrim(p_autor), ''), 'admin'), true);
  perform public.prospectare_noteaza(p_firma, 'nota', 'whatsapp',
    jsonb_build_object('text', 'Oprirea s-a ridicat: ' || v_motiv, 'oprire_ridicata', v_cod));
  return true;
end;
$$;

-- 3. Regulile de canal: o firmă ținută deoparte nu merge pe WhatsApp ---------------------------------------

create or replace function public.prospectare_poate_canal_in(f public.prospectare_firme, p_canal text, p_zi date)
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(
    f.etapa not in ('nu_contacta', 'client', 'respins')
    and f.link_demo is not null and f.demo_verificat
    and not (f.date_extra ? 'duplicat_de')
    and not (p_canal = 'whatsapp' and f.tinuta_cod is not null)
    and case p_canal
      when 'email' then f.email_la is null and public.prospectare_email_valid(f)
      when 'whatsapp' then f.whatsapp_la is null and f.este_mobil and not f.telefon_gresit
      when 'telefon' then f.telefon_la is null and f.telefon is not null and not f.telefon_gresit
      else false
    end
    and (
      -- Primul contact.
      (f.etapa = 'site_gata' and f.email_la is null and f.whatsapp_la is null and f.telefon_la is null)
      -- Permis de un admin, din fișa firmei.
      or coalesce(f.canal_permis = p_canal, false)
      -- Al doilea canal: WhatsApp după email sau email după WhatsApp, din ziua de după primul,
      -- cât firma nu e pe telefon și n-a răspuns.
      or (p_canal in ('email', 'whatsapp')
          and f.etapa in ('site_gata', 'email_trimis', 'whatsapp_trimis')
          and f.telefon_la is null
          and coalesce((case p_canal when 'email' then f.whatsapp_la else f.email_la end) < public.prospectare_inceput_zi(p_zi), false)
          and not public.prospectare_a_raspuns(f))
    ), false)
$$;

create or replace function public.prospectare_motiv_canal_in(f public.prospectare_firme, p_canal text, p_zi date)
returns text
language sql
stable
set search_path = public
as $$
  select case
    when public.prospectare_poate_canal_in(f, p_canal, p_zi) then null
    when f.etapa = 'nu_contacta' then '„Nu contacta”'
    when f.date_extra ? 'duplicat_de' then format('duplicat al #%s', f.date_extra ->> 'duplicat_de')
    when f.etapa in ('client', 'respins') then format('etapa „%s”', f.etapa)
    when p_canal = 'whatsapp' and f.whatsapp_la is null and f.tinuta_cod is not null then format('ținută deoparte: %s', f.tinuta_motiv)
    when f.link_demo is null then 'site-ul demo nu are link'
    when not f.demo_verificat then 'linkul demo nu e verificat (site nepublicat)'
    when p_canal = 'email' and f.email_la is not null then 'a primit deja email'
    when p_canal = 'whatsapp' and f.whatsapp_la is not null then 'a primit deja WhatsApp'
    when p_canal = 'telefon' and f.telefon_la is not null then 'e deja în lista de apeluri'
    when p_canal = 'email' and f.email is null then 'fără adresă de email'
    when p_canal = 'email' and not public.prospectare_email_valid(f) then 'emailul nu e verificat ca bun (sau firma e doar pentru WhatsApp)'
    when p_canal <> 'email' and f.telefon_gresit then 'număr greșit: merge doar pe email'
    when p_canal = 'whatsapp' and not f.este_mobil then 'fără număr de mobil'
    when p_canal = 'telefon' and f.telefon is null then 'fără telefon'
    when f.canal_permis is distinct from p_canal and f.telefon_la is not null then 'e pe telefon (în lista de apeluri sau „Sună înapoi”)'
    when p_canal = 'telefon' and (f.email_la is not null or f.whatsapp_la is not null) then 'contactată deja pe ' ||
      concat_ws(', ', case when f.email_la is not null then 'email' end, case when f.whatsapp_la is not null then 'WhatsApp' end) ||
      ': telefonul se permite din fișa firmei'
    when f.etapa in ('cercetat', 'site_in_lucru') then format('etapa „%s”: site-ul nu e gata', f.etapa)
    when f.etapa not in ('site_gata', 'email_trimis', 'whatsapp_trimis') then format('etapa „%s”: continuă omul', f.etapa)
    when public.prospectare_a_raspuns(f) then 'a răspuns la email: continuă omul'
    when (case p_canal when 'email' then f.whatsapp_la else f.email_la end) >= public.prospectare_inceput_zi(p_zi) then
      format('a primit %s în aceeași zi: %s pleacă de a doua zi', case p_canal when 'email' then 'WhatsApp' else 'email' end,
        case p_canal when 'email' then 'emailul' else 'WhatsApp-ul' end)
    else 'nu poate merge pe acest canal'
  end
$$;

-- 4. /termina: designul demo-ului --------------------------------------------------------------------------

create or replace function public.prospectare_termina_lot(p_dispozitiv uuid, p_firme jsonb, p_sesiune text default '1')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nume text;
  e jsonb;
  v_i integer := 0;
  v_id uuid;
  v_link text;
  v_capt text;
  v_verif boolean;
  v_detalii jsonb;
  v_mobil text;
  v_doar jsonb;
  v_problema text;
  v_puncte jsonb;
  v_design text;
  v_ridicata boolean;
  f public.prospectare_firme%rowtype;
  g public.prospectare_firme%rowtype;
  v_rez jsonb := '[]'::jsonb;
  v_ok integer := 0;
  v_cod text;
  v_mesaj text;
  v_final jsonb := '[]'::jsonb;
  r jsonb;
  v_s text := public.prospectare_sesiune(p_sesiune);
begin
  select nume into v_nume from public.prospectare_dispozitive where id = p_dispozitiv and activ;
  if not found then
    raise exception 'Robotul nu există sau e dezactivat.' using errcode = 'PR401';
  end if;
  if jsonb_typeof(p_firme) <> 'array' or jsonb_array_length(p_firme) = 0 then
    raise exception 'Trimite firmele ca listă.' using errcode = 'PR422';
  end if;
  if jsonb_array_length(p_firme) > 100 then
    raise exception 'Cel mult 100 de firme într-o cerere.' using errcode = 'PR422';
  end if;
  perform set_config('prospectare.autor', v_nume, true);

  perform 1 from public.prospectare_firme x
    where x.id in (select public.prospectare_firma_din(el) from jsonb_array_elements(p_firme) el)
    order by x.id
    for update;

  for e in select value from jsonb_array_elements(p_firme) loop
    v_i := v_i + 1;
    begin
      if jsonb_typeof(e) <> 'object' then
        raise exception 'Fiecare firmă e un obiect: firma_id, domeniu sau nr, plus link_demo.' using errcode = 'PR422';
      end if;
      v_link := nullif(btrim(e ->> 'link_demo'), '');
      v_capt := nullif(btrim(e ->> 'captura_url'), '');
      v_verif := coalesce(nullif(e ->> 'link_verificat', '')::boolean, true);
      v_detalii := case when jsonb_typeof(e -> 'detalii') = 'object' then e -> 'detalii' else '{}'::jsonb end;
      if v_link is null or v_link !~ '^https://[^\s]+$' or char_length(v_link) > 500 then
        raise exception 'Linkul demo trebuie să fie o adresă https://.' using errcode = 'PR422';
      end if;
      if v_capt is not null and (v_capt !~ '^https://[^\s]+$' or char_length(v_capt) > 1000) then
        raise exception 'Linkul capturii trebuie să fie o adresă https:// (Drive).' using errcode = 'PR422';
      end if;
      if char_length(v_detalii::text) > 5000 then
        raise exception 'detalii: cel mult 5000 de caractere.' using errcode = 'PR422';
      end if;
      -- Ce copiază /termina în firmă (39): de sus sau din `detalii` (robotul de până acum le pune acolo).
      v_mobil := nullif(btrim(coalesce(e ->> 'telefon_mobil', v_detalii ->> 'telefon_mobil', e ->> 'mobil', v_detalii ->> 'mobil', '')), '');
      if v_mobil is not null and (char_length(v_mobil) > 40 or not public.prospectare_e_mobil(v_mobil)) then
        v_mobil := null;
      end if;
      v_doar := case when jsonb_typeof(coalesce(e -> 'doar_whatsapp', v_detalii -> 'doar_whatsapp')) = 'boolean'
        then coalesce(e -> 'doar_whatsapp', v_detalii -> 'doar_whatsapp') end;
      v_problema := nullif(left(btrim(regexp_replace(coalesce(e ->> 'problema', v_detalii ->> 'problema', ''), '\s+', ' ', 'g')), 500), '');
      v_puncte := public.prospectare_puncte(coalesce(e -> 'puncte', v_detalii -> 'puncte'));
      -- Designul demo-ului (40). Un nume greșit se refuză, nu se pierde în tăcere.
      v_design := nullif(lower(btrim(coalesce(e ->> 'design', v_detalii ->> 'design', ''))), '');
      if v_design is not null and v_design !~ '^[a-z0-9][a-z0-9._-]{0,59}$' then
        raise exception 'design: litere, cifre, punct, liniuță; cel mult 60 de caractere.' using errcode = 'PR422';
      end if;
      v_id := public.prospectare_firma_din(e);
      if v_id is null then
        raise exception 'Firma nu există: %.', coalesce(e ->> 'firma_id', e ->> 'domeniu', '#' || (e ->> 'nr'), '(fără firma_id, domeniu sau nr)') using errcode = 'PR404';
      end if;
      select * into f from public.prospectare_firme where id = v_id;

      perform set_config('prospectare.motiv', 'Site demo gata', true);
      update public.prospectare_firme
        set etapa = case when etapa in ('cercetat', 'site_in_lucru') then 'site_gata' else etapa end,
            link_demo = v_link,
            captura_url = coalesce(v_capt, captura_url),
            de_refacut = false,
            site_gata_la = case when site_gata_la is null or de_refacut or link_demo is distinct from v_link then now() else site_gata_la end,
            construit_de = coalesce(v_nume, construit_de),
            demo_verificat = v_verif,
            design = coalesce(v_design, design),
            evaluare = 'eligibila',
            evaluare_motiv = case when evaluare = 'respinsa' then null else evaluare_motiv end,
            -- Mobilul robotului înlocuiește doar un fix (sau lipsa telefonului); un mobil existent rămâne.
            telefon = case when v_mobil is not null and (telefon is null or not public.prospectare_e_mobil(telefon)) then v_mobil else telefon end,
            telefon_gresit = case when v_mobil is not null and (telefon is null or not public.prospectare_e_mobil(telefon)) then false else telefon_gresit end,
            date_extra = date_extra || jsonb_build_object('status_robot', 'gata', 'terminat_la', now())
              || jsonb_strip_nulls(jsonb_build_object(
                   'doar_whatsapp', v_doar,
                   'problema', v_problema,
                   'puncte', v_puncte,
                   'telefon_fix', case when v_mobil is not null and telefon is not null and not public.prospectare_e_mobil(telefon) then telefon end))
        where id = v_id
        returning * into g;
      delete from public.prospectare_rezervari where firma_id = v_id;
      -- Demo-ul refăcut ridică singur oprirea „rito” (doar pe ea), odată publicat cu alt design.
      v_ridicata := g.tinuta_cod = 'rito' and v_design is not null and v_design not like 'rito-%' and v_verif;
      if v_ridicata then
        perform public.prospectare_ridica_oprirea(g.id, 'rito', v_nume);
      end if;
      if g.link_demo is distinct from f.link_demo or g.demo_verificat is distinct from f.demo_verificat or g.etapa is distinct from f.etapa then
        perform public.prospectare_noteaza(g.id, 'site', null,
          jsonb_strip_nulls(jsonb_build_object('dispozitiv', p_dispozitiv, 'sesiune', v_s, 'link_demo', v_link, 'captura_url', v_capt, 'link_verificat', v_verif))
            || v_detalii);
      end if;
      v_ok := v_ok + 1;
      v_rez := v_rez || jsonb_build_object('index', v_i, 'firma_id', g.id, 'nr', g.nr, 'etapa', g.etapa, 'link_demo', g.link_demo,
        'demo_verificat', g.demo_verificat, 'telefon', g.telefon, 'este_mobil', g.este_mobil, 'design', g.design, 'oprire_ridicata', coalesce(v_ridicata, false));
    exception when others then
      get stacked diagnostics v_cod = returned_sqlstate, v_mesaj = message_text;
      v_rez := v_rez || jsonb_build_object('index', v_i, 'firma_id', e ->> 'firma_id', 'domeniu', e ->> 'domeniu', 'nr', e -> 'nr',
        'eroare', jsonb_build_object('cod', v_cod, 'mesaj', v_mesaj));
    end;
  end loop;

  -- Numerele de site (contactarea nu mai pornește singură: firmele se distribuie din tabelul Firme).
  if v_ok > 0 then
    perform public.prospectare_numeroteaza_site();
  end if;

  for r in select value from jsonb_array_elements(v_rez) loop
    if r ? 'eroare' then
      v_final := v_final || r;
    else
      v_final := v_final || (r || jsonb_build_object('nr_site', (select x.nr_site from public.prospectare_firme x where x.id = (r ->> 'firma_id')::uuid)));
    end if;
  end loop;
  return jsonb_build_object('terminate', v_ok, 'erori', jsonb_array_length(v_rez) - v_ok, 'firme', v_final);
end;
$$;

-- 5. Drepturi ------------------------------------------------------------------------------------------------

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.prospectare_tine_deoparte(uuid[], text, text, text)',
    'public.prospectare_ridica_oprirea(uuid, text, text)',
    'public.prospectare_termina_lot(uuid, jsonb, text)'
  ] loop
    execute format('revoke all on function %s from public', fn);
    execute format('revoke all on function %s from anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;

-- Verificarea (toate rândurile trebuie să fie `true`).
select 'coloanele noi: design și oprirea' as verificare,
  (select count(*) = 5 from information_schema.columns where table_schema = 'public' and table_name = 'prospectare_firme'
    and column_name in ('design', 'tinuta_cod', 'tinuta_motiv', 'tinuta_la', 'tinuta_de')) as ok
union all
select 'funcțiile noi doar pentru cheia de service',
  not has_function_privilege('authenticated', 'public.prospectare_tine_deoparte(uuid[], text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.prospectare_ridica_oprirea(uuid, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.prospectare_termina_lot(uuid, jsonb, text)', 'execute');
