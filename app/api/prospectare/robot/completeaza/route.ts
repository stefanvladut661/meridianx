import { z } from "zod";
import { citestePng, urcaCaptura } from "@/lib/prospectare/capturi";
import { rpc } from "@/lib/prospectare/db";
import { campuriNecunoscute, doarCunoscute, methodNotAllowed, robotRoute, UUID, type FirmaCompletata } from "@/lib/prospectare/robot-api";

/**
 * POST /api/prospectare/robot/completeaza — mesajul, captura și datele care lipsesc, la firmele deja construite,
 * fără /termina încă o dată (migrarea 41). Etapa, linkul demo și canalele nu se ating.
 *
 *   { "firme": [ { "firma_id" | "domeniu" | "nr": …, "mesaj_whatsapp", "sablon_folosit", "captura", "site_verificat_la",
 *                  "problema", "puncte", "email", "telefon_mobil" }, … ] }        (cel mult 100, cel mult 4 MB pe cerere)
 *      → { "ok": true, "completate": 2, "erori": 0, "firme": [ { index, firma_id, nr, scrise: […], neschimbate: […], respinse: { camp: motiv } } ] }
 *
 * Fiecare câmp trimis apare în răspuns. `captura` = PNG în base64, cel mult 300 KB.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Câmpurile se verifică unul câte unul (în bază): unul greșit se respinge singur, nu pică toată cererea.
const campuri = {
  firma_id: UUID.optional(),
  domeniu: z.string().trim().min(3).max(253).optional(),
  nr: z.number().int().positive().optional(),
  mesaj_whatsapp: z.unknown().optional(),
  sablon_folosit: z.unknown().optional(),
  site_verificat_la: z.unknown().optional(),
  problema: z.unknown().optional(),
  puncte: z.unknown().optional(),
  email: z.unknown().optional(),
  telefon_mobil: z.unknown().optional(),
  captura: z.unknown().optional(),
};

const schema = z.object({ firme: z.array(z.looseObject(campuri)).min(1, "lista e goală").max(100, "cel mult 100 de firme într-o cerere") });

export const POST = robotRoute(schema, async (robot, body) => {
  const result = await rpc<{ completate: number; erori: number; firme: FirmaCompletata[] }>("prospectare_completeaza_lot", {
    p_dispozitiv: robot.id,
    p_firme: body.firme.map((f) => ({ ...doarCunoscute(f, campuri), captura: undefined })),
  });
  if (!result.ok) return result;

  const firme = result.data.firme.map((r, i) => (r.eroare ? r : { ...r, respinse: { ...r.respinse, ...campuriNecunoscute(body.firme[i], campuri) } }));

  // Capturile, câte 5 deodată.
  const cuCaptura = firme.map((r, i) => ({ r, captura: body.firme[i].captura })).filter((x) => !x.r.eroare && x.captura !== undefined);
  for (let i = 0; i < cuCaptura.length; i += 5) {
    await Promise.all(
      cuCaptura.slice(i, i + 5).map(async ({ r, captura }) => {
        const png = citestePng(captura);
        const pusa = png.ok && r.firma_id ? await urcaCaptura(r.firma_id, png.bytes) : null;
        if (pusa?.ok) r.scrise = [...(r.scrise ?? []), "captura"];
        else r.respinse = { ...r.respinse, captura: !png.ok ? png.motiv : pusa && !pusa.ok ? pusa.message : "firma nu s-a găsit" };
      })
    );
  }
  return { ok: true, data: { completate: result.data.completate, erori: result.data.erori, firme } };
});

export const GET = methodNotAllowed;
