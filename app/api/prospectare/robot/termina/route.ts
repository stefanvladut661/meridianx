import { z } from "zod";
import { rpc } from "@/lib/prospectare/db";
import { campuriNecunoscute, doarCunoscute, eMobil, httpsUrl, methodNotAllowed, robotRoute, UUID, type FirmaCompletata } from "@/lib/prospectare/robot-api";

/**
 * POST /api/prospectare/robot/termina — site-ul demo e gata și publicat.
 *
 * Orice firmă publicată de robot, nu doar cea rezervată de el (migrarea 37); una sau mai multe odată.
 * Firma se dă după `firma_id`, `domeniu` sau `nr` (numărul de cercetare). Trece pe „Site gata”,
 * primește linkul demo și captura (link de Drive), iar rezervarea ei (a oricui) se închide.
 *
 *   { "firma_id" | "domeniu" | "nr": …, "link_demo": "https://…", "captura_url": "https://drive…", "link_verificat": true, "detalii": {…} }
 *      → { "ok": true, "firma": { firma_id, nr, nr_site, etapa, link_demo, demo_verificat } }
 *   Opțional, pe fiecare firmă: "telefon_mobil", "doar_whatsapp", "problema", "puncte" (listă de 2–3 rânduri), "design",
 *   "mesaj_whatsapp", "sablon_folosit", "site_verificat_la", "email". Captura (PNG) se urcă separat, la /completeaza.
 *   { "firme": [ { … ca mai sus … }, … ] }            (cel mult 100)
 *      → { "ok": true, "terminate": 2, "erori": 1, "firme": [ { index, firma_id, nr, nr_site, … } | { index, …, eroare: { cod, mesaj } } ] }
 *
 * `nr_site` = numărul site-ului: crescător, fără goluri, dat de bază o singură dată, când linkul e
 * verificat. Aceeași firmă raportată din nou își păstrează numărul. Firma intră în distribuție doar cu
 * linkul verificat (implicit da: ruta se cheamă după publicare și verificarea linkului).
 */

export const dynamic = "force-dynamic";

const detalii = z
  .record(z.string(), z.unknown())
  .optional()
  .refine((d) => JSON.stringify(d ?? {}).length <= 5000, "detalii: cel mult 5000 de caractere");

// Fără firma_id, domeniu sau nr, baza răspunde pe poziția firmei: 404, „Firma nu există”.
const firma = z.looseObject({
  firma_id: UUID.optional(),
  domeniu: z.string().trim().min(3).max(253).optional(),
  nr: z.number().int().positive().optional(),
  link_demo: httpsUrl,
  captura_url: z.string().trim().max(1000).regex(/^https:\/\/\S+$/, "trebuie să fie o adresă https://").optional(),
  link_verificat: z.boolean().optional(),
  detalii,
  // Ce copiază /termina în firmă (migrarea 39): mobilul (înlocuiește doar un fix), „doar WhatsApp”, problema
  // site-ului vechi și cele 3 schimbări (pentru mesajul WhatsApp). Pot veni și în `detalii`.
  telefon_mobil: z.string().trim().max(40).optional(),
  doar_whatsapp: z.boolean().optional(),
  problema: z.string().trim().max(500).optional(),
  puncte: z.union([z.array(z.string().trim().max(300)).max(6), z.string().trim().max(2000)]).optional(),
  // Designul demo-ului (migrarea 40). Unul care nu începe cu „rito-” ridică singur oprirea „demo pe Rito”.
  design: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{0,59}$/, "litere, cifre, punct, liniuță; cel mult 60 de caractere").optional(),
  // Mesajul gata scris și datele lui (migrarea 41): se verifică separat; unul greșit se respinge singur, site-ul rămâne publicat.
  mesaj_whatsapp: z.unknown().optional(),
  sablon_folosit: z.unknown().optional(),
  site_verificat_la: z.unknown().optional(),
  email: z.unknown().optional(),
});
const DE_COMPLETAT = ["mesaj_whatsapp", "sablon_folosit", "site_verificat_la", "email"] as const;

// O firmă sau `{ firme: [...] }`: forma se alege după cheia `firme`, ca erorile să arate câmpul exact.
const schema = z.preprocess(
  (v) => (v && typeof v === "object" && !Array.isArray(v) ? { ...v, forma: "firme" in v ? "lot" : "una" } : v),
  z.discriminatedUnion("forma", [z.object({ forma: z.literal("lot"), firme: z.array(firma).min(1).max(100) }), firma.extend({ forma: z.literal("una") })])
);

type Rezultat = {
  firma_id?: string;
  nr?: number;
  nr_site?: number | null;
  telefon?: string | null;
  scrise?: string[];
  neschimbate?: string[];
  respinse?: Record<string, string>;
  eroare?: { cod: string; mesaj: string };
};

const cifre = (v: unknown): string => String(v ?? "").replace(/\D/g, "").slice(-9);

/** Codul de eroare al bazei (PR404, PR422…) → statusul HTTP, ca la celelalte rute. */
function status(cod: string | undefined): number {
  const m = /^PR(\d{3})$/.exec(cod ?? "");
  return m ? (m[1] === "410" ? 409 : Number(m[1])) : 500;
}

export const POST = robotRoute(schema, async (robot, body) => {
  const lot = body.forma === "lot";
  // Cheia `forma` (pusă de schemă) nu contează pentru bază: firma se caută după firma_id, domeniu sau nr.
  const firme = body.forma === "lot" ? body.firme : [body];
  const result = await rpc<{ terminate: number; erori: number; firme: Rezultat[] }>("prospectare_termina_lot", {
    p_dispozitiv: robot.id,
    p_sesiune: robot.sesiune,
    p_firme: firme.map((f) => ({ ...doarCunoscute(f, firma.shape), detalii: f.detalii ?? {}, link_verificat: f.link_verificat ?? true })),
  });
  if (!result.ok) return result;

  // Mesajul și datele lui, doar la firmele publicate acum.
  const deCompletat = result.data.firme.flatMap((r, i) =>
    !r.eroare && r.firma_id && DE_COMPLETAT.some((k) => firme[i][k] !== undefined)
      ? [{ r, camp: { firma_id: r.firma_id, ...Object.fromEntries(DE_COMPLETAT.filter((k) => firme[i][k] !== undefined).map((k) => [k, firme[i][k]])) } }]
      : []
  );
  if (deCompletat.length) {
    const c = await rpc<{ firme: FirmaCompletata[] }>("prospectare_completeaza_lot", { p_dispozitiv: robot.id, p_firme: deCompletat.map((x) => x.camp) });
    deCompletat.forEach(({ r, camp }, i) => {
      const x = c.ok ? c.data.firme[i] : undefined;
      if (x && !x.eroare) {
        r.scrise = x.scrise;
        r.neschimbate = x.neschimbate;
        r.respinse = x.respinse;
      } else {
        const motiv = x?.eroare?.mesaj ?? (c.ok ? "nu s-a scris" : c.message);
        r.respinse = Object.fromEntries(Object.keys(camp).filter((k) => k !== "firma_id").map((k) => [k, motiv]));
      }
    });
  }
  // Ce n-a intrat se spune: câmpurile necunoscute, captura (se urcă la /completeaza), mobilul greșit sau al doilea mobil.
  result.data.firme.forEach((r, i) => {
    if (r.eroare) return;
    const f = firme[i];
    const necunoscute = campuriNecunoscute(f, firma.shape);
    delete necunoscute.forma;
    if ("captura" in f) necunoscute.captura = "se urcă separat, la /completeaza";
    if (f.telefon_mobil) {
      if (!eMobil(f.telefon_mobil)) necunoscute.telefon_mobil = "nu e un mobil românesc";
      else if (cifre(f.telefon_mobil) !== cifre(r.telefon)) necunoscute.telefon_mobil = "firma are deja alt mobil";
    }
    r.respinse = { ...r.respinse, ...necunoscute };
  });

  const ok = result.data.firme.filter((f) => !f.eroare);
  if (ok.length) {
    // Pagina Roboți: ce a făcut robotul ultima dată.
    const ce = ok.length === 1 ? `a publicat #${String(ok[0].nr ?? "")} (site ${String(ok[0].nr_site ?? "")})` : `a publicat ${ok.length} site-uri`;
    await rpc("prospectare_robot_ce_face", { p_dispozitiv: robot.id, p_tip: "constructie", p_detaliu: ce, p_sesiune: robot.sesiune });
  }

  if (!lot) {
    const f = result.data.firme[0];
    if (f?.eroare) return { ok: false, message: f.eroare.mesaj, status: status(f.eroare.cod) };
    return { ok: true, data: { firma: f } };
  }
  return { ok: true, data: { terminate: result.data.terminate, erori: result.data.erori, firme: result.data.firme } };
});

export const GET = methodNotAllowed;
