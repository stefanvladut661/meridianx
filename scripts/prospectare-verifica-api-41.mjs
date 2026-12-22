// Proba HTTP a câmpurilor din migrarea 41 (/completeaza, /termina cu mesaj, `telefon_mobil` în /firme și /evaluare,
// câmpurile necunoscute în răspuns), DOAR pe un server LOCAL legat de o bază de TEST din Docker (pgprospectare).
//
//   node scripts/prospectare-verifica-api-41.mjs http://localhost:3939 [baza de test, implicit „test”]
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { crc32, deflateSync } from "node:zlib";

const SERVER = (process.argv[2] ?? "").replace(/\/$/, "");
const DB = process.argv[3] ?? "test";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(SERVER)) {
  console.error("Dă adresa serverului LOCAL, ex. http://localhost:3939 (proba nu rulează pe alt host).");
  process.exit(1);
}
const TOKEN = "mrx_robot_" + randomBytes(24).toString("base64url");
const R = randomBytes(3).toString("hex");
const sql = (q) => execFileSync("docker", ["exec", "-i", "pgprospectare", "psql", "-U", "postgres", "-d", DB, "-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
sql(`select set_config('prospectare.autor', 'proba api', false);
insert into public.prospectare_dispozitive (nume, proprietar, token_hash) values ('PC Proba 41 ${R}', 'stefan', '${createHash("sha256").update(TOKEN).digest("hex")}');
insert into public.prospectare_firme (nume, domeniu, telefon, etapa, link_demo, demo_verificat, site_gata_la) values
  ('API 41 gata', 'gata-${R}.ro', '0264 111 222', 'site_gata', 'https://demo.test/gata-${R}/', true, now());
insert into public.prospectare_firme (nume, domeniu, etapa) values ('API 41 noua', 'noua-${R}.ro', 'site_in_lucru');`);

const cere = async (ruta, corp) => {
  const r = await fetch(`${SERVER}/api/prospectare/robot/${ruta}`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(corp),
  });
  return { status: r.status, j: await r.json() };
};
/** Un PNG adevărat, de o culoare. */
const png = (w, h) => {
  const bucata = (tip, date) => {
    const t = Buffer.concat([Buffer.from(tip), date]);
    const lung = Buffer.alloc(4);
    lung.writeUInt32BE(date.length);
    const suma = Buffer.alloc(4);
    suma.writeUInt32BE(crc32(t));
    return Buffer.concat([lung, t, suma]);
  };
  const antet = Buffer.alloc(13);
  antet.writeUInt32BE(w, 0);
  antet.writeUInt32BE(h, 4);
  antet.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), bucata("IHDR", antet), bucata("IDAT", deflateSync(Buffer.alloc((w * 3 + 1) * h, 90))), bucata("IEND", Buffer.alloc(0))]);
};
const mesaj = (link) => `Bună ziua, sunt {nume_titular} de la MeridianX. Butonul de telefon nu merge.\n\nVedeți aici: ${link}\n\nCe părere aveți?`;
let ok = 0;
let picate = 0;
const verifica = (cond, nume, extra) => {
  if (cond) ok++;
  else picate++;
  console.log(`${cond ? "ok  " : "PICAT"} ${nume}${cond ? "" : ` ${JSON.stringify(extra)}`}`);
};

// /completeaza
let r = await cere("completeaza", {
  firme: [
    { domeniu: `gata-${R}.ro`, mesaj_whatsapp: mesaj(`https://demo.test/gata-${R}/`), sablon_folosit: "Primul mesaj", captura: png(600, 400).toString("base64"), site_verificat_la: "2026-12-20", telefon_mobil: "0744 111 222", email: "o@gata.ro", culoare: "roșu" },
    { domeniu: `nu-exista-${R}.ro`, mesaj_whatsapp: "x" },
  ],
});
let f = r.j.firme?.[0];
verifica(r.status === 200 && ["mesaj_whatsapp", "sablon_folosit", "captura", "site_verificat_la", "telefon_mobil", "email"].every((k) => f.scrise.includes(k)), "/completeaza scrie toate câmpurile", r);
verifica(f?.respinse?.culoare === "câmp necunoscut: ignorat", "câmpul necunoscut apare în răspuns", f);
verifica(r.j.firme?.[1]?.eroare?.cod === "PR404" && r.j.erori === 1, "firma necunoscută: eroare doar pe rândul ei", r.j);
verifica(sql(`select mesaj_whatsapp like '%{link_demo}%' and captura_la is not null and este_mobil from public.prospectare_firme where domeniu = 'gata-${R}.ro'`) === "t", "mesajul, captura și mobilul sunt în bază");
r = await cere("completeaza", { firme: [{ domeniu: `gata-${R}.ro`, captura: Buffer.from("nu sunt poză").toString("base64"), mesaj_whatsapp: "fără variabile, dar destul de lung" }] });
f = r.j.firme?.[0];
verifica(f?.respinse?.captura === "nu e un PNG" && f?.respinse?.mesaj_whatsapp && f.scrise.length === 0, "captura și mesajul greșite: respinse cu motiv", f);
r = await cere("completeaza", { firme: [{ domeniu: `gata-${R}.ro`, captura: png(4001, 300).toString("base64") }] });
verifica(/4001/.test(r.j.firme?.[0]?.respinse?.captura ?? ""), "captura prea lată: respinsă", r.j);
r = await cere("completeaza", { firme: [] });
verifica(r.status === 422, "listă goală: 422", r);

// /termina
r = await cere("termina", { domeniu: `noua-${R}.ro`, link_demo: `https://demo.test/noua-${R}/`, telefon_mobil: "0745 222 333", design: "atelier", mesaj_whatsapp: mesaj(`https://demo.test/noua-${R}`), sablon_folosit: "Primul mesaj", site_verificat_la: "2026-12-22", email: "greșit", captura: "x", altceva: 1 });
f = r.j.firma;
verifica(r.status === 200 && f.etapa === "site_gata" && f.design === "atelier" && f.scrise.includes("mesaj_whatsapp"), "/termina publică și scrie mesajul (cu linkul nou)", r);
verifica(f?.respinse?.email && /completeaza/.test(f.respinse.captura) && f.respinse.altceva && !("forma" in f.respinse), "/termina spune ce n-a primit", f);
r = await cere("termina", { firme: [{ domeniu: `noua-${R}.ro`, link_demo: `https://demo.test/noua-${R}/`, telefon_mobil: "0745 999 999" }] });
verifica(r.j.firme?.[0]?.respinse?.telefon_mobil === "firma are deja alt mobil" && r.j.firme[0].telefon === "0745 222 333", "/termina: mobilul existent rămâne", r.j);

// /firme
r = await cere("firme", { firme: [{ domeniu: `cercetata-${R}.ro`, telefon: "021 333 4444", telefon_mobil: "0746 333 444", ceva: true }, { domeniu: `gata-${R}.ro`, telefon_mobil: "0799 000 000" }, { domeniu: `alta-${R}.ro`, telefon_mobil: "021 000 0000" }] });
verifica(r.status === 200 && r.j.rezultat.adaugate === 2 && r.j.campuri_respinse.length === 3, "/firme primește telefon_mobil și spune ce a respins", r.j);
verifica(/alt mobil/.test(r.j.campuri_respinse?.[1]?.respinse?.telefon_mobil ?? ""), "/firme: mobilul existent rămâne", r.j);
verifica(sql(`select telefon || '|' || (date_extra ->> 'telefon_fix') from public.prospectare_firme where domeniu = 'cercetata-${R}.ro'`) === "0746 333 444|021 333 4444", "/firme: mobilul e telefonul, fixul se păstrează");

// /evaluare
r = await cere("evaluare", { actiune: "noteaza", firme: [{ domeniu: `evaluata-${R}.ro`, scor: 70, evaluare: "eligibila", telefon: "021 555 6666", telefon_mobil: "0747 555 666", x: 1 }] });
verifica(r.status === 200 && r.j.adaugate === 1 && r.j.campuri_respinse?.[0]?.respinse?.x, "/evaluare primește telefon_mobil", r.j);
verifica(sql(`select telefon || '|' || (date_extra ->> 'telefon_fix') || '|' || este_mobil from public.prospectare_firme where domeniu = 'evaluata-${R}.ro'`) === "0747 555 666|021 555 6666|true", "/evaluare: mobilul e telefonul, fixul se păstrează");

console.log(`\nAPI 41: ${ok} ok, ${picate} picate.`);
process.exit(picate ? 1 : 0);
