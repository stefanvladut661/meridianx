import { z } from "zod";
import { db, rpc } from "@/lib/prospectare/db";
import { campuriNecunoscute, cuMobil, doarCunoscute, firmaCercetata, methodNotAllowed, respinseDin, robotRoute } from "@/lib/prospectare/robot-api";

/**
 * POST /api/prospectare/robot/firme — firmele cercetate de robot, adăugate
 * sau actualizate, potrivite pe domeniu. Robotul trimite date de cercetare și,
 * cel mult, etapa „site_in_lucru” (aleasă pentru construit); canalele (email,
 * WhatsApp, telefon), linkul demo și etapele de contact nu se schimbă de aici.
 * Corp: { "firme": [ { "domeniu": "firma.ro", "nume": "…", … } ] } (1–500).
 * `telefon_mobil` merge la nivelul de sus: un mobil existent rămâne, un fix se înlocuiește. Câmpurile
 * necunoscute sau respinse apar în `campuri_respinse`.
 */

export const dynamic = "force-dynamic";

const MAX_EXTRA = 20_000;

/** Domeniul, ca în bază: fără protocol, www și cale. */
const domeniuCurat = (v: string): string => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#:].*$/, "");
const cifreleNumarului = (v: string | undefined): string => (v ?? "").replace(/\D/g, "").slice(-9);

const schema = z.object({
  firme: z
    .array(firmaCercetata)
    .min(1, "lista e goală")
    .max(500, "cel mult 500 de firme într-o cerere")
    .refine((firme) => firme.every((f) => JSON.stringify(f.date_extra ?? {}).length <= MAX_EXTRA), `date_extra: cel mult ${MAX_EXTRA} de caractere pe firmă`),
});

export const POST = robotRoute(schema, async (robot, body) => {
  const firme = body.firme.map((f) => {
    const { firma, respinse } = cuMobil(doarCunoscute(f, firmaCercetata.shape) as typeof f);
    return { firma, domeniu: f.domeniu, respinse: { ...respinse, ...campuriNecunoscute(f, firmaCercetata.shape) } };
  });
  const result = await rpc<Record<string, unknown>>("prospectare_upsert_firme", {
    p_firme: firme.map((f) => f.firma),
    p_sursa: "robot",
    p_autor: robot.nume,
    p_proba: false,
  });
  if (!result.ok) return result;

  // Un mobil trimis peste alt mobil nu se scrie: se spune.
  const cuMobilNou = firme.filter((f, i) => body.firme[i].telefon_mobil && !f.respinse.telefon_mobil);
  const client = db();
  for (let i = 0; client && i < cuMobilNou.length; i += 100) {
    const lot = cuMobilNou.slice(i, i + 100);
    const { data } = await client.from("prospectare_firme").select("domeniu, telefon").in("domeniu", lot.map((f) => domeniuCurat(f.domeniu)));
    const telefon = new Map((data ?? []).map((x) => [String(x.domeniu), String(x.telefon ?? "")]));
    for (const f of lot) {
      const pastrat = telefon.get(domeniuCurat(f.domeniu));
      const trimis = body.firme[firme.indexOf(f)].telefon_mobil;
      if (pastrat && cifreleNumarului(pastrat) !== cifreleNumarului(trimis)) f.respinse.telefon_mobil = "firma are deja alt mobil";
    }
  }
  return { ok: true, data: { rezultat: result.data, campuri_respinse: respinseDin(firme) } };
});

export const GET = methodNotAllowed;
