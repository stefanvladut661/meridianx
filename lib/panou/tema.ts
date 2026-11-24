/**
 * Tema panoului (admin și Vault): închisă, ca până acum, sau deschisă.
 *
 * Alegerea stă într-un cookie, nu în localStorage: layout-ul îl citește pe
 * server și desenează direct tema bună pe <html> (`data-panou-tema`), deci
 * pagina nu clipește în tema greșită la încărcare. Butonul din bara de sus
 * scrie cookie-ul și schimbă atributul pe loc, fără reîncărcare.
 *
 * Fără server-only: același fișier îl folosesc și layout-urile, și butonul.
 */
export const TEMA_COOKIE = "panou-tema";

export type PanouTema = "inchisa" | "deschisa";

/** Orice altă valoare (lipsă, veche, stricată) înseamnă tema închisă. */
export function parseTema(value: string | null | undefined): PanouTema {
  return value === "deschisa" ? "deschisa" : "inchisa";
}
