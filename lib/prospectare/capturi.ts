import { db, failure, NO_DB, rpc, type Result } from "./db";

/**
 * Capturile demo-urilor (bucket-ul privat `prospectare-capturi`, migrarea 41): un PNG pe firmă, urcat de
 * robot, văzut în admin și lipit de om în WhatsApp. Se citesc doar prin ruta din admin, după sesiune.
 */

const BUCKET = "prospectare-capturi";
/** Cât încape pentru toate firmele în stocarea proiectului. */
export const CAPTURA_MAX_KB = 300;

const caleCaptura = (firmaId: string): string => `demo/${firmaId}.png`;

/** PNG-ul din base64 (cu sau fără `data:image/png;base64,`), verificat: semnătura, dimensiunile, mărimea. */
export function citestePng(base64: unknown): { ok: true; bytes: Buffer } | { ok: false; motiv: string } {
  if (typeof base64 !== "string" || !base64.trim()) return { ok: false, motiv: "PNG în base64" };
  const curat = base64.trim().replace(/^data:image\/png;base64,/, "");
  if (!/^[A-Za-z0-9+/\s]+={0,2}\s*$/.test(curat)) return { ok: false, motiv: "nu e base64 valid" };
  const bytes = Buffer.from(curat, "base64");
  const semnatura = bytes.length > 45 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.toString("latin1", 12, 16) === "IHDR";
  if (!semnatura) return { ok: false, motiv: "nu e un PNG" };
  // Un PNG tăiat la jumătate s-ar lipi stricat în WhatsApp.
  if (bytes.toString("latin1", bytes.length - 8, bytes.length - 4) !== "IEND") return { ok: false, motiv: "PNG-ul e incomplet" };
  if (bytes.length > CAPTURA_MAX_KB * 1024) return { ok: false, motiv: `are ${Math.ceil(bytes.length / 1024)} KB: cel mult ${CAPTURA_MAX_KB} KB` };
  const latime = bytes.readUInt32BE(16);
  const inaltime = bytes.readUInt32BE(20);
  if (latime < 200 || inaltime < 200 || latime > 4000 || inaltime > 4000) return { ok: false, motiv: `are ${latime}×${inaltime}: între 200 și 4000 de pixeli pe latură` };
  return { ok: true, bytes };
}

export async function urcaCaptura(firmaId: string, bytes: Buffer): Promise<Result<{ la: string }>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const cale = caleCaptura(firmaId);
  const { error } = await client.storage.from(BUCKET).upload(cale, bytes, { contentType: "image/png", upsert: true, cacheControl: "0" });
  if (error) return { ok: false, message: /not found/i.test(error.message) ? "locul capturilor lipsește: rulează migrarea 41" : `stocarea a refuzat captura: ${error.message}` };
  const pusa = await rpc<string>("prospectare_pune_captura", { p_firma: firmaId, p_cale: cale });
  return pusa.ok ? { ok: true, data: { la: pusa.data } } : pusa;
}

/** Captura firmei, pentru admin. `null` = firma n-are captură. */
export async function descarcaCaptura(firmaId: string): Promise<Result<Blob | null>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data: firma, error } = await client.from("prospectare_firme").select("captura_cale").eq("id", firmaId).maybeSingle();
  if (error) return failure(error);
  if (!firma?.captura_cale) return { ok: true, data: null };
  const fisier = await client.storage.from(BUCKET).download(firma.captura_cale as string);
  if (fisier.error || !fisier.data) return { ok: false, message: "Captura nu s-a putut citi din stocare." };
  return { ok: true, data: fisier.data };
}
