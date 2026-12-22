/**
 * Captura demo-ului, copiată în clipboard la „Trimite”. Se descarcă dinainte (primele rânduri, apoi la trecerea
 * peste buton), ca la clic să fie deja aici: copierea trebuie să se termine înainte să se deschidă fila WhatsApp,
 * altfel fila noastră pierde focusul și browserul refuză clipboardul.
 */

const pregatite = new Map<string, Promise<Blob>>();
/** Cât așteptăm copierea; peste, mesajul pleacă fără poză. Browserul lasă fila nouă să se deschidă ~5 s după clic. */
const ASTEPTARE_MS = 2500;
/** Câte capturi ținem în memorie (cel mult 300 KB fiecare). */
const PASTRATE = 20;

export const urlCaptura = (id: string, la: string): string => `/admin/prospectare/captura/${id}?v=${encodeURIComponent(la)}`;

export function pregatestePoza(id: string, la: string): Promise<Blob> {
  const url = urlCaptura(id, la);
  const gata = pregatite.get(url);
  if (gata) return gata;
  const p = fetch(url, { credentials: "same-origin" }).then(async (r) => {
    if (!r.ok) throw new Error("captura nu s-a citit");
    const blob = await r.blob();
    return blob.type === "image/png" ? blob : new Blob([blob], { type: "image/png" });
  });
  pregatite.set(url, p);
  // O descărcare căzută se reia la următoarea încercare.
  p.catch(() => pregatite.delete(url));
  if (pregatite.size > PASTRATE) pregatite.delete(pregatite.keys().next().value as string);
  return p;
}

/** Copiază captura ca PNG. `false`: browserul n-a lăsat, captura nu s-a citit sau a durat prea mult. */
export async function copiazaPoza(id: string, la: string): Promise<boolean> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
  try {
    // ClipboardItem primește promisiunea, nu poza: Safari cere scrierea chiar în clic.
    const scriere = navigator.clipboard.write([new ClipboardItem({ "image/png": pregatestePoza(id, la) })]).then(() => true);
    scriere.catch(() => undefined);
    return await Promise.race([scriere, new Promise<false>((r) => setTimeout(() => r(false), ASTEPTARE_MS))]);
  } catch {
    return false;
  }
}
