import { z } from "zod";
import { rpc } from "@/lib/prospectare/db";
import { campuriNecunoscute, cuMobil, doarCunoscute, methodNotAllowed, respinseDin, robotRoute } from "@/lib/prospectare/robot-api";

/**
 * POST /api/prospectare/robot/evaluare — firmele evaluate de roboți.
 *
 *   { "actiune": "verifica", "domenii": ["firma.ro", "https://www.alta.ro/"] }
 *      → { "deja_evaluate": [{ domeniu, nr, etapa, evaluare, scor, motiv, evaluat_la, nume, nisa, calculator }], "noi": ["alta.ro"] }
 *      Un domeniu deja evaluat (de oricine, eligibil sau respins) se sare: nu se mai cercetează.
 *   { "actiune": "noteaza", "nisa_id": 12, "firme": [{ "domeniu", "nume", "scor", "evaluare": "eligibila" | "respinsa", "motiv", … }] }
 *      Se notează TOATE firmele evaluate, și cele respinse (cu motivul și scorul). Din cele respinse
 *      rămân doar domeniul, numele, nișa, scorul, motivul, data și calculatorul (`date_extra.calculator`,
 *      altfel numele robotului); nu apar în tabelul Firme (migrarea 37).
 *      `telefon_mobil` merge la nivelul de sus (fixul de lângă el rămâne la `date_extra.telefon_fix`).
 *      Răspunsul: campuri_respinse (necunoscute sau greșite, pe firmă), adaugate, eligibile, respinse, deja_evaluate (sărite), invalide.
 *      Cifrele nișei cresc singure. Firmele eligibile cu scor ≥ prag (Setări), cu email
 *      sau mobil, intră în coada comună de construcție (/rezerva).
 */

export const dynamic = "force-dynamic";

const text = (max: number) => z.string().trim().max(max);

const campuri = {
  domeniu: text(253).min(3),
  nume: text(300).optional(),
  site_vechi: text(500).optional(),
  nisa: text(200).optional(),
  oras: text(120).optional(),
  judet: text(60).optional(),
  scor: z.number().int().min(0).max(1000),
  evaluare: z.enum(["eligibila", "respinsa"]),
  motiv: text(500).optional(),
  telefon: text(40).optional(),
  telefon_mobil: text(40).optional(),
  email: z.email().max(320).optional(),
  persoana_contact: text(200).optional(),
  date_extra: z.record(z.string(), z.unknown()).optional(),
};

const firma = z
  .looseObject(campuri)
  .refine((f) => f.evaluare !== "respinsa" || Boolean(f.motiv), { message: "la firmele respinse, motivul e obligatoriu", path: ["motiv"] });

const schema = z.discriminatedUnion("actiune", [
  z.object({ actiune: z.literal("verifica"), domenii: z.array(text(253).min(3)).min(1).max(1000) }),
  z.object({ actiune: z.literal("noteaza"), nisa_id: z.number().int().positive().optional(), firme: z.array(firma).min(1).max(500) }),
]);

export const POST = robotRoute(schema, async (robot, body) => {
  if (body.actiune === "verifica") {
    const result = await rpc<Record<string, unknown>>("prospectare_evaluare_verifica", { p_domenii: body.domenii });
    if (!result.ok) return result;
    return { ok: true, data: result.data };
  }
  const firme = body.firme.map((f) => {
    const { firma, respinse } = cuMobil(doarCunoscute(f, campuri) as typeof f);
    return { firma, domeniu: f.domeniu, respinse: { ...respinse, ...campuriNecunoscute(f, campuri) } };
  });
  const result = await rpc<Record<string, unknown>>("prospectare_evaluare_noteaza", {
    p_dispozitiv: robot.id,
    p_sesiune: robot.sesiune,
    p_nisa_id: body.nisa_id ?? null,
    p_firme: firme.map((f) => f.firma),
  });
  if (!result.ok) return result;
  return { ok: true, data: { ...result.data, campuri_respinse: respinseDin(firme) } };
});

export const GET = methodNotAllowed;
