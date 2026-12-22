#!/bin/bash
# Migrarea 41 sub concurență: 5 firme gata de trimis; 6 oameni (pe 2 conturi) apasă deodată „Trimite” pe fiecare.
# Fiecare firmă pleacă o singură dată, de pe un singur cont; ceilalți primesc refuz, fără blocaje.
W=$(mktemp -d)
q(){ docker exec -i pgprospectare psql -U postgres -d test -X -q -tA "$@"; }
q <<'SQL' >/dev/null
select set_config('prospectare.autor', 'test', false);
update public.prospectare_canale set activ = true, motiv = null where canal = 'whatsapp';
update public.prospectare_conturi_whatsapp set activ = true where id in (1, 2);
insert into public.prospectare_firme (nr, nume, domeniu, telefon, etapa, link_demo, demo_verificat, site_gata_la)
select 9510 + g, 'Trimite conc ' || g, 'dm-tc' || g || '.ro', '0722 910 ' || lpad(g::text, 3, '0'), 'site_gata', 'https://demo.alfa.test/tc' || g || '/', true, now()
from generate_series(1, 5) g on conflict do nothing;
SQL
for om in 1 2 3 4 5 6; do
  # Fiecare om le ia în altă ordine.
  ord=$([ $((om % 2)) = 0 ] && echo desc || echo asc)
  (for nr in $(q -c "select nr from public.prospectare_firme where nr between 9511 and 9515 order by nr $ord"); do
    q -c "select 'trimis ' || (public.prospectare_whatsapp_trimite((select id from public.prospectare_firme where nr = $nr), ($om % 2 + 1)::smallint, 'fila-om-$om', 'om-$om') ->> 'nr')" 2>&1
  done) > "$W/$om" &
done
wait
trimise=$(cat "$W"/* | grep -c '^trimis'); refuz=$(cat "$W"/* | grep -c 'a primit deja WhatsApp'); blocaje=$(cat "$W"/* | grep -ci deadlock)
marcate=$(q -c "select count(*) from public.prospectare_firme where nr between 9511 and 9515 and whatsapp_la is not null")
note=$(q -c "select count(*) from public.prospectare_activitate a join public.prospectare_firme f on f.id = a.firma_id where f.nr between 9511 and 9515 and a.tip = 'whatsapp'")
echo "Concurență trimitere (41): 6 oameni × 5 firme → $trimise trimise, $refuz refuzate, marcate = $marcate, însemnări = $note, blocaje = $blocaje"
rm -rf "$W"
[ "$trimise" = "5" ] && [ "$refuz" = "25" ] && [ "$marcate" = "5" ] && [ "$note" = "5" ] && [ "$blocaje" = "0" ]
