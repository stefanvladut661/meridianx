#!/bin/bash
# Testele prospectării pe un Postgres LOCAL în Docker (niciodată pe producție).
# Folosire, din rădăcina repo-ului:  bash supabase/tests/prospectare/ruleaza.sh
# Pornește (o dată) containerul `pgprospectare` din imaginea oficială postgres:17-alpine,
# face baza `test` de la zero, rulează migrările 28–34 de două ori (trebuie să fie
# reluabile), apoi testele regulilor și proba de concurență; apoi migrarea 35 de două ori
# peste baza cu date (ca pe producție), testele distribuției și proba ei de concurență; apoi
# migrarea 36 de două ori, testele „email și WhatsApp” și proba de concurență a completării; apoi
# migrarea 37 de două ori, testele tabelului (numărul de site, evaluările, /termina) și proba de concurență a numerelor;
# apoi migrarea 38 de două ori, testele sesiunilor robotului și proba de concurență a sesiunilor (același token).
set -u
T=$(cd "$(dirname "$0")" && pwd); M="$T/../../migrations"
if ! docker ps --format "{{.Names}}" | grep -qx pgprospectare && ! docker start pgprospectare >/dev/null 2>&1; then
  docker rm -f pgprospectare >/dev/null 2>&1
  docker run -d --name pgprospectare -p 54329:5432 -e POSTGRES_PASSWORD=doar-local-de-test postgres:17-alpine >/dev/null || exit 1
fi
for i in $(seq 1 30); do docker exec pgprospectare pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
q(){ docker exec -i pgprospectare psql -U postgres -d test -X -q -tA -v ON_ERROR_STOP=1 "$@"; }
docker exec pgprospectare psql -U postgres -X -q -c 'drop database if exists test with (force)' -c 'create database test' >/dev/null || exit 1
q < "$T/00-supabase-roluri.sql" >/dev/null || exit 1
q < "$T/01-admini-test.sql" >/dev/null || exit 1
for runda in 1 2; do
  for f in "$M"/00000000000028_*.sql "$M"/00000000000029_*.sql "$M"/00000000000030_*.sql "$M"/00000000000031_*.sql "$M"/00000000000032_*.sql "$M"/00000000000033_*.sql "$M"/00000000000034_*.sql; do
    out=$(q < "$f" 2>&1) || { echo "MIGRARE PICATĂ ($runda): $f"; echo "$out" | tail -5; exit 1; }
    echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în $f:"; echo "$out" | grep '|f$'; exit 1; }
  done
done
echo "Migrările 28–34: rulate de două ori, toate verificările true."
rez=$(q -1 < "$T/reguli.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Reguli: $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta.sh" || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000035_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 35"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 35:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 35: rulată de două ori peste baza testelor, toate verificările true."
rez=$(q -1 < "$T/distributie.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Distribuție: $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-distributie.sh" || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000036_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 36"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 36:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 36: rulată de două ori peste baza testelor, toate verificările true."
rez=$(q -1 < "$T/multicanal.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Email și WhatsApp (36): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-multicanal.sh" || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000037_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 37"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 37:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 37: rulată de două ori peste baza testelor, toate verificările true."
echo "$out" | grep '|t$' | sed 's/|t$//' | sed 's/^/  /'
rez=$(q -1 < "$T/tabel.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Tabelul Firme (37): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-nr-site.sh" || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000038_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 38"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 38:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 38: rulată de două ori peste baza testelor, toate verificările true."
rez=$(q -1 < "$T/sesiuni.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Sesiunile robotului (38): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-sesiuni.sh"
[ $? -eq 0 ] || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000039_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 39"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 39:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 39: rulată de două ori peste baza testelor, toate verificările true."
echo "$out" | grep '|t$' | sed 's/|t$//' | sed 's/^/  /'
[ -f "$T/distribuire.sql" ] || exit 0
rez=$(q -1 < "$T/distribuire.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Distribuirea manuală (39): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-distribuire.sh"
[ $? -eq 0 ] || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000040_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 40"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 40:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 40: rulată de două ori peste baza testelor, toate verificările true."
rez=$(q < "$T/opriri.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "Opririle și designul (40): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
for runda in 1 2; do
  out=$(q < "$M"/00000000000041_*.sql 2>&1) || { echo "MIGRARE PICATĂ ($runda): 41"; echo "$out" | tail -5; exit 1; }
  echo "$out" | grep -q '|f$' && { echo "VERIFICARE FALSĂ în 41:"; echo "$out" | grep '|f$'; exit 1; }
done
echo "Migrarea 41: rulată de două ori peste baza testelor, toate verificările true."
rez=$(q < "$T/fara-coada.sql" 2>&1 | grep -E '^(ok|ERROR)')
echo "$rez" | sed 's/→ \([0-9A-Z]*\): .*/→ \1/'
ok=$(echo "$rez" | grep -c '^ok'); bad=$(echo "$rez" | grep -c '^ERROR')
echo "WhatsApp fără coadă (41): $ok ok, $bad picate."
[ "$bad" -eq 0 ] || exit 1
bash "$T/concurenta-fara-coada.sh"
