import { db, failure, NO_DB, type Result } from "./db";
import type {
  Activitate,
  Canal,
  CanalStare,
  CanalProgramare,
  Casuta,
  CicluZi,
  ContWhatsapp,
  Dispozitiv,
  EmailTrimis,
  FirmaInLucru,
  LacatPublicare,
  SesiuneRobot,
  Terminal,
  Etapa,
  Firma,
  FirmaProgramabila,
  FirmaRand,
  FiltreProgramare,
  ListaCuFirma,
  Nisa,
  NisaStatus,
  OptiuniDistributie,
  PaginaWhatsapp,
  Programare,
  ProgramareCuFirma,
  RaspunsEmail,
  RezumatDistributie,
  SablonMesaj,
  Setari,
  StareProgramare,
  Utilizator,
  ZiCasute,
} from "./types";

/**
 * Citirile paginilor Prospectare. Doar pe server, după garda de admin din
 * layout (cheia de service ocolește RLS). Nu importa din componente client.
 */

export const COLOANE_FIRMA =
  "id, nr, nr_site, grupa_tabel, nume, domeniu, site_vechi, nisa, oras, judet, scor, telefon, este_mobil, email, persoana_contact, etapa, email_la, whatsapp_la, whatsapp_cont, telefon_la, canal_permis, canal_permis_motiv, canal_permis_la, canal_permis_de, evaluare, evaluare_motiv, evaluat_la, evaluat_de, nisa_id, link_demo, captura_url, lot, slug, de_refacut, site_gata_la, construit_de, demo_verificat, telefon_gresit, apel_incercari, nota, alocat_lui, alocat_la, alocat_de, captura_la, site_verificat_la, design, tinuta_cod, tinuta_motiv, tinuta_la, tinuta_de, telefon_fix:date_extra->>telefon_fix, creat_la, actualizat_la";

const MIN_FIRMA = "id, nr, nume, domeniu, etapa, persoana_contact, oras";

/** Supabase dă cel mult 1000 de rânduri pe cerere: citim pe pagini. */
async function toate<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>, max = 20000): Promise<Result<T[]>> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) return failure(error);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { ok: true, data: out };
}

// ---------------------------------------------------------------------------
// Rezumat și opțiuni
// ---------------------------------------------------------------------------

export interface Rezumat {
  total: number;
  etape: Partial<Record<Etapa, number>>;
  /** Etapele firmelor din tabelul Firme (fără cele respinse la evaluare). Din migrarea 37. */
  etape_vizibile?: Partial<Record<Etapa, number>>;
  /** Site-urile cu număr (migrarea 37): câte, ultimul număr, câte încă necontactate / contactate. */
  site_uri?: { numerotate: number; ultimul: number; necontactate: number; contactate: number };
  /** Câte firme au primit fiecare canal (o firmă poate avea email și WhatsApp). */
  canale: { email: number; whatsapp: number; telefon: number; email_si_whatsapp: number; fara: number };
  de_refacut: number;
  /** Firme pe care le poți pune în lista de apeluri: site gata, fără email, WhatsApp sau telefon. */
  rezerva_telefon: number;
  /** Câte firme sunt acum în lista de WhatsApp (continuă). */
  whatsapp_lista: number;
  /** Firme cu al doilea canal permis din fișă, încă nefolosit. */
  recontactari_permise: number;
  /** Coada comună de construcție: cercetate, eligibile, cu scor ≥ prag, cu email sau mobil, nerezervate. */
  coada_constructie: number;
  evaluate: { eligibile: number; respinse: number };
  nise: { libere: number; rezervate: number; terminate: number };
  in_lucru: number;
  roboti_activi: number;
  roboti: number;
  azi: {
    apeluri: number;
    apeluri_facute: number;
    whatsapp_trimise: number;
    /** Trimise azi pe fiecare cont (cheia = numărul contului). */
    whatsapp_pe_cont: Record<string, number>;
    /** Firme evaluate azi de roboți. */
    evaluate: number;
    emailuri: number;
    raspunsuri: number;
    bounce: number;
    site_uri: number;
    interesati: number;
  };
}

export async function citesteRezumat(): Promise<Result<Rezumat>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_rezumat");
  if (error) return failure(error);
  return { ok: true, data: data as Rezumat };
}

export interface Optiune {
  v: string;
  n: number;
}
export interface Optiuni {
  nise: Optiune[];
  orase: Optiune[];
  judete: Optiune[];
  loturi: Optiune[];
}

export async function citesteOptiuni(): Promise<Result<Optiuni>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_optiuni");
  if (error) return failure(error);
  return { ok: true, data: data as Optiuni };
}

// ---------------------------------------------------------------------------
// Firme
// ---------------------------------------------------------------------------

export interface FiltreFirme {
  q?: string | null;
  etapa?: Etapa | null;
  /** Canalul folosit: „a primit X”, „doar X” (niciun alt canal) sau „fara” (necontactate). */
  canal?: Canal | "fara" | "doar_email" | "doar_whatsapp" | null;
  /** Lista de construcție: terminalul căruia i-a fost alocată firma (migrarea 39). */
  alocat?: string | null;
  nisa?: string | null;
  oras?: string | null;
  lot?: string | null;
  /** „recente” (implicit): cele mai noi site-uri gata primele. „site”: necontactatele sus, apoi contactatele, după numărul de site. */
  ordine?: OrdineFirme;
}

export type OrdineFirme = "recente" | "site" | "nr" | "actualizat" | "nume";


/** Ce folosim din constructorul de interogări Supabase (fără tipurile lui adânci, care încetinesc tsc). */
interface Filtrabil {
  eq(column: string, value: unknown): Filtrabil;
  is(column: string, value: null): Filtrabil;
  not(column: string, operator: string, value: null): Filtrabil;
  gte(column: string, value: number): Filtrabil;
  gt(column: string, value: number): Filtrabil;
  in(column: string, values: readonly number[]): Filtrabil;
  or(filters: string): Filtrabil;
}

interface Ordonabil {
  order(column: string, options: { ascending: boolean; nullsFirst?: boolean }): Ordonabil;
}

function aplicaFiltre<Q>(query: Q, f: FiltreFirme): Q {
  let q = query as unknown as Filtrabil;
  // Firmele respinse la evaluare (doar evidența minimă) nu apar niciodată. Cele fără site apar doar
  // prin căutare sau filtrul de etapă: tabelul principal are doar firmele cu site (migrarea 37).
  q = q.gt("grupa_tabel", 0);
  // Listele de construcție au mai ales firme fără site: filtrul „Alocate lui” le arată și pe ele.
  if (!f.etapa && !(f.q ?? "").trim() && !f.alocat) q = q.in("grupa_tabel", [1, 2]);
  if (f.etapa) q = q.eq("etapa", f.etapa);
  if (f.alocat) q = q.eq("alocat_lui", f.alocat);
  // Canalul folosit: o firmă poate avea email și WhatsApp, deci filtrul e „a primit X” sau „doar X”.
  if (f.canal === "fara") q = q.is("email_la", null).is("whatsapp_la", null).is("telefon_la", null);
  else if (f.canal === "doar_email") q = q.not("email_la", "is", null).is("whatsapp_la", null).is("telefon_la", null);
  else if (f.canal === "doar_whatsapp") q = q.not("whatsapp_la", "is", null).is("email_la", null).is("telefon_la", null);
  else if (f.canal) q = q.not(`${f.canal}_la`, "is", null);
  if (f.nisa) q = q.eq("nisa", f.nisa);
  if (f.oras) q = q.eq("oras", f.oras);
  if (f.lot) q = q.eq("lot", f.lot);
  const text = (f.q ?? "").trim().replace(/[%,()*]/g, " ").slice(0, 80).trim();
  if (text) {
    const nr = /^#?\d+$/.test(text) ? Number(text.replace("#", "")) : null;
    const like = `%${text}%`;
    q = q.or([`nume.ilike.${like}`, `domeniu.ilike.${like}`, `email.ilike.${like}`, `telefon.ilike.${like}`, nr ? `nr.eq.${nr}` : null].filter(Boolean).join(","));
  }
  return q as unknown as Q;
}

export async function citesteFirme(f: FiltreFirme, pagina = 1, pePagina = 50): Promise<Result<{ randuri: FirmaRand[]; total: number }>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const from = (Math.max(1, pagina) - 1) * pePagina;
  const query = ordoneaza(aplicaFiltre(client.from("prospectare_firme").select(COLOANE_FIRMA, { count: "exact" }), f), f.ordine);
  const { data, error, count } = await query.range(from, from + pePagina - 1);
  if (error) return failure(error);
  return { ok: true, data: { randuri: (data ?? []) as FirmaRand[], total: count ?? 0 } };
}

/**
 * Ordinea tabelului. Implicit: cele mai recente site-uri gata. „site”: sus firmele cu site încă necontactate, dedesubt cele cu site
 * contactate (email și/sau WhatsApp), apoi (la căutare sau pe etapă) cele fără site; în fiecare grupă,
 * numărul de site descrescător, apoi numărul de cercetare.
 */
function ordoneaza<Q>(query: Q, ordine: OrdineFirme | undefined): Q {
  const q = query as unknown as Ordonabil;
  const r =
    ordine === "nr"
      ? q.order("nr", { ascending: true })
      : ordine === "actualizat"
        ? q.order("actualizat_la", { ascending: false })
        : ordine === "nume"
          ? q.order("nume", { ascending: true })
          : ordine !== "site"
            ? q.order("site_gata_la", { ascending: false, nullsFirst: false }).order("nr", { ascending: false })
            : q.order("grupa_tabel", { ascending: true }).order("nr_site", { ascending: false, nullsFirst: false }).order("nr", { ascending: false });
  return r as unknown as Q;
}

/** Toate firmele pentru filtre (exportul CSV), pe pagini de câte 1000, în ordinea tabelului. */
export async function citesteFirmeExport(f: FiltreFirme): Promise<Result<FirmaRand[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  return toate<FirmaRand>((from, to) =>
    ordoneaza(aplicaFiltre(client.from("prospectare_firme").select(COLOANE_FIRMA), f), f.ordine).order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: FirmaRand[] | null; error: { code?: string; message?: string } | null }>
  );
}

/**
 * „Selectează tot (din filtrul curent)”: id-urile tuturor firmelor din filtre, pe toate paginile, în ordinea
 * tabelului (cel mult `max`).
 */
export async function citesteIdsFirme(f: FiltreFirme, max = 5000): Promise<Result<string[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const r = await toate<{ id: string }>(
    (from, to) =>
      ordoneaza(aplicaFiltre(client.from("prospectare_firme").select("id"), f), f.ordine).order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{
        data: { id: string }[] | null;
        error: { code?: string; message?: string } | null;
      }>,
    max
  );
  if (!r.ok) return r;
  return { ok: true, data: r.data.slice(0, max).map((x) => x.id) };
}

export interface FisaFirma {
  firma: Firma;
  activitate: Activitate[];
  liste: { id: number; data: string; utilizator: Utilizator; canal: "telefon"; rezultat: string | null; incercari: number }[];
  rezervare: { dispozitiv: string; tip_lucru: string; expira_la: string } | null;
  /** Pentru un duplicat (`date_extra.duplicat_de`): firma originală, dacă e în bază. */
  original: { nr: number; firma: Pick<Firma, "id" | "nr" | "nume" | "domeniu" | "etapa"> | null } | null;
  /**
   * Programările firmei (distribuția pe canale), cele mai noi primele, cu numele contului de WhatsApp.
   * `null` = nu s-au putut citi: restul fișei se vede oricum.
   */
  programari: (Programare & { cont_nume: string | null })[] | null;
}

export async function citesteFisa(id: string): Promise<Result<FisaFirma | null>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: true, data: null };
  const [firma, activitate, liste, rezervare, programari, conturi] = await Promise.all([
    client.from("prospectare_firme").select(`${COLOANE_FIRMA}, mesaj_whatsapp, mesaj_la, mesaj_de, mesaj_editat, sablon_folosit, date_extra`).eq("id", id).maybeSingle(),
    client.from("prospectare_activitate").select("id, firma_id, tip, canal, autor, detalii, la").eq("firma_id", id).order("la", { ascending: false }).order("id", { ascending: false }).limit(200),
    client.from("prospectare_liste_zi").select("id, data, utilizator, canal, rezultat, incercari").eq("firma_id", id).order("data", { ascending: false }).limit(30),
    client.from("prospectare_rezervari").select("tip_lucru, expira_la, sesiune, prospectare_dispozitive(nume)").eq("firma_id", id).gt("expira_la", new Date().toISOString()).maybeSingle(),
    // Aceeași interogare ca `citesteProgramariFirma`, în același drum.
    client
      .from("prospectare_programari")
      .select("id, firma_id, canal, zi, sursa, casuta, cont_whatsapp, utilizator, stare, zi_ceruta, creat_la, creat_de, inchis_la, motiv")
      .eq("firma_id", id)
      .order("creat_la", { ascending: false })
      .limit(20),
    client.from("prospectare_conturi_whatsapp").select("id, nume"),
  ]);
  for (const r of [firma, activitate, liste, rezervare]) if (r.error) return failure(r.error);
  // Programările nu opresc fișa: fără ele (sau fără conturi), restul se vede.
  if (programari.error) failure(programari.error);
  const numeCont = new Map(((conturi.error ? [] : conturi.data) ?? []).map((c) => [Number(c.id), String(c.nume)]));
  const programariFirma: FisaFirma["programari"] = programari.error
    ? null
    : ((programari.data ?? []) as Programare[]).map((p) => ({ ...p, cont_nume: p.cont_whatsapp === null ? null : (numeCont.get(Number(p.cont_whatsapp)) ?? null) }));
  if (!firma.data) return { ok: true, data: null };
  const rez = rezervare.data as { tip_lucru: string; expira_la: string; sesiune?: string | null; prospectare_dispozitive: { nume: string } | { nume: string }[] | null } | null;
  const disp = rez ? (Array.isArray(rez.prospectare_dispozitive) ? rez.prospectare_dispozitive[0] : rez.prospectare_dispozitive) : null;
  // Duplicatul arată spre firma originală (aceeași firmă, alt site): fișa pune linkul spre ea.
  const nrOriginal = Number((firma.data as Firma).date_extra?.duplicat_de);
  let original: FisaFirma["original"] = null;
  if (Number.isInteger(nrOriginal) && nrOriginal > 0) {
    const o = await client.from("prospectare_firme").select("id, nr, nume, domeniu, etapa").eq("nr", nrOriginal).maybeSingle();
    original = { nr: nrOriginal, firma: o.error ? null : ((o.data as Pick<Firma, "id" | "nr" | "nume" | "domeniu" | "etapa"> | null) ?? null) };
  }
  return {
    ok: true,
    data: {
      firma: firma.data as Firma,
      activitate: (activitate.data ?? []) as Activitate[],
      liste: (liste.data ?? []) as FisaFirma["liste"],
      rezervare: rez ? { dispozitiv: `${disp?.nume ?? "robot"}${rez.sesiune ? ` (sesiunea ${rez.sesiune})` : ""}`, tip_lucru: rez.tip_lucru, expira_la: rez.expira_la } : null,
      original,
      programari: programariFirma,
    },
  };
}

// ---------------------------------------------------------------------------
// Listele zilei
// ---------------------------------------------------------------------------

/** Mută pe azi listele neterminate din zilele trecute (o dată, la deschiderea paginii). */
export async function reporteazaListe(): Promise<void> {
  const client = db();
  if (!client) return;
  const { error } = await client.rpc("prospectare_reporteaza_liste");
  if (error) failure(error);
}

export async function citesteListaZi(utilizator: Utilizator, canal: "telefon", data: string): Promise<Result<ListaCuFirma[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data: rows, error } = await client
    .from("prospectare_liste_zi")
    .select(`id, data, utilizator, canal, firma_id, rezultat, incercari, suna_inapoi_la, nota, firma:prospectare_firme(${COLOANE_FIRMA})`)
    .eq("utilizator", utilizator)
    .eq("canal", canal)
    .eq("data", data)
    .order("id", { ascending: true })
    .limit(1000);
  if (error) return failure(error);
  const randuri = (rows ?? []).map((r) => {
    const row = r as unknown as ListaCuFirma & { firma: FirmaRand | FirmaRand[] };
    return { ...row, firma: Array.isArray(row.firma) ? row.firma[0] : row.firma } as ListaCuFirma;
  });
  return { ok: true, data: randuri.filter((r) => r.firma) };
}

export interface GrupaRezerva {
  nisa: string | null;
  oras: string | null;
  judet: string | null;
  scor: number | null;
  este_mobil: boolean;
  /** Lotul, calculatorul și ziua site-ului gata (migrarea 35), pentru filtrele importului. */
  lot: string | null;
  construit_de: string | null;
  zi_gata: string | null;
  n: number;
}

/** Rezerva pentru lista de apeluri, grupată: pagina numără singură câte firme intră pe filtre. */
export async function citesteRezerva(): Promise<Result<GrupaRezerva[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  return toate<GrupaRezerva>((from, to) => client.rpc("prospectare_rezerva_grupe").range(from, to) as unknown as PromiseLike<{ data: GrupaRezerva[] | null; error: { code?: string; message?: string } | null }>);
}

// ---------------------------------------------------------------------------
// Lista de WhatsApp (continuă)
// ---------------------------------------------------------------------------

/** Miezul nopții de azi la București, ca moment ISO (ziua contorului „trimise azi”). */
export function inceputAziBucuresti(acum = Date.now()): string {
  const parti = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Bucharest", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(acum));
  const v = (t: Intl.DateTimeFormatPartTypes) => Number(parti.find((p) => p.type === t)?.value ?? 0);
  const peretele = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour") % 24, v("minute"), v("second"));
  const decalaj = peretele - Math.floor(acum / 1000) * 1000;
  return new Date(Date.UTC(v("year"), v("month") - 1, v("day")) - decalaj).toISOString();
}

export interface ListaWhatsapp {
  /** Firmele din listă, de la scorul cel mai mare (cel mult `limit`). */
  firme: FirmaRand[];
  /** Câte sunt în listă în total. */
  total: number;
  /** Trimise azi, cele mai noi întâi. */
  trimiseAzi: FirmaRand[];
  /** Trimise azi pe fiecare cont (cheia = numărul contului). */
  peCont: Record<string, number>;
}

/** Lista de WhatsApp: firmele cu site gata, mobil și niciun contact (plus cele cu WhatsApp permis din fișă) intră singure. */
export async function citesteListaWhatsapp(limit = 200): Promise<Result<ListaWhatsapp>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const [coada, rezumat, trimise] = await Promise.all([
    client.rpc("prospectare_whatsapp_coada", { p_limit: limit, p_offset: 0 }).select(COLOANE_FIRMA),
    client.rpc("prospectare_rezumat"),
    client.from("prospectare_firme").select(COLOANE_FIRMA).gte("whatsapp_la", inceputAziBucuresti()).order("whatsapp_la", { ascending: false }).limit(500),
  ]);
  for (const r of [coada, rezumat, trimise]) if (r.error) return failure(r.error);
  const rez = rezumat.data as Rezumat;
  return {
    ok: true,
    data: {
      firme: (coada.data ?? []) as unknown as FirmaRand[],
      total: rez.whatsapp_lista ?? 0,
      trimiseAzi: (trimise.data ?? []) as FirmaRand[],
      peCont: rez.azi?.whatsapp_pe_cont ?? {},
    },
  };
}

// ---------------------------------------------------------------------------
// Setări
// ---------------------------------------------------------------------------

/** Pagina WhatsApp (migrarea 41): lista comună de trimis (primele `cate`), trimisele de azi, ținutele deoparte. */
export async function citestePaginaWhatsapp(cate: number): Promise<Result<PaginaWhatsapp>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_whatsapp_pagina", { p_limit: cate });
  if (error) return failure(error);
  return { ok: true, data: data as PaginaWhatsapp };
}

/** Șabloanele cu nume din Setări. */
export async function citesteSabloane(): Promise<Result<SablonMesaj[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.from("prospectare_sabloane").select("id, nume, text, actualizat_la, actualizat_de").order("id", { ascending: true });
  if (error) return failure(error);
  return { ok: true, data: (data ?? []) as SablonMesaj[] };
}

export async function citesteSetari(): Promise<Result<Setari>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_setari")
    .select("incercari_max, whatsapp_pe_cont, rezervare_ore, scor_minim_constructie, email_plafon_casuta, apeluri_pe_zi, cereri_pe_minut, sablon_whatsapp_primul, sablon_whatsapp_dupa_apel, sablon_script_apel, whatsapp_deschide, whatsapp_ordine, actualizat_la, actualizat_de")
    .eq("id", 1)
    .maybeSingle();
  if (error) return failure(error);
  if (!data) return { ok: false, message: "Setările prospectării lipsesc: rulează din nou migrarea 28 în Supabase → SQL Editor." };
  return { ok: true, data: data as Setari };
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

export async function citesteCasute(azi: string): Promise<Result<Casuta[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const [casute, zi, setari] = await Promise.all([
    client.from("prospectare_casute").select("adresa, domeniu, limita_zi, incalzire_activa, activa").order("domeniu").order("adresa"),
    client.from("prospectare_casute_zi").select("adresa, trimise, limita, limita_atinsa_la, bounce, raspunsuri").eq("zi", azi),
    client.from("prospectare_setari").select("email_plafon_casuta").eq("id", 1).maybeSingle(),
  ]);
  if (casute.error) return failure(casute.error);
  if (zi.error) return failure(zi.error);
  // Limita zilei, ca la programare: cea pusă pe căsuță, altfel plafonul de încălzire din Setări (migrarea 35).
  const plafon = setari.error ? null : ((setari.data as { email_plafon_casuta?: number } | null)?.email_plafon_casuta ?? null);
  const peAdresa = new Map((zi.data ?? []).map((z) => [z.adresa as string, z]));
  return {
    ok: true,
    data: (casute.data ?? []).map((c) => {
      const z = peAdresa.get(c.adresa as string) as { trimise: number; limita: number | null; limita_atinsa_la: string | null; bounce: number; raspunsuri: number } | undefined;
      return {
        ...(c as Pick<Casuta, "adresa" | "domeniu" | "limita_zi" | "incalzire_activa" | "activa">),
        trimise_azi: z?.trimise ?? 0,
        limita_azi: !c.activa ? 0 : ((c.limita_zi as number | null) ?? plafon ?? z?.limita ?? null),
        limita_atinsa_la: z?.limita_atinsa_la ?? null,
        bounce_azi: z?.bounce ?? 0,
        raspunsuri_azi: z?.raspunsuri ?? 0,
      };
    }),
  };
}

/** Ultimele `zile` zile (inclusiv azi), adunate pe toate căsuțele. */
export async function citesteIstoricCasute(azi: string, zile = 14): Promise<Result<ZiCasute[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const start = new Date(`${azi}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (zile - 1));
  const de = start.toISOString().slice(0, 10);
  const { data, error } = await client.from("prospectare_casute_zi").select("zi, trimise, raspunsuri, bounce").gte("zi", de).lte("zi", azi).limit(5000);
  if (error) return failure(error);
  const peZi = new Map<string, ZiCasute>();
  for (let i = 0; i < zile; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const k = d.toISOString().slice(0, 10);
    peZi.set(k, { zi: k, trimise: 0, raspunsuri: 0, bounce: 0 });
  }
  for (const r of (data ?? []) as ZiCasute[]) {
    const z = peZi.get(r.zi);
    if (z) {
      z.trimise += r.trimise;
      z.raspunsuri += r.raspunsuri;
      z.bounce += r.bounce;
    }
  }
  return { ok: true, data: [...peZi.values()] };
}

/** O căsuță, cu tot ce a trimis de la primul email: totalul și fiecare zi (din `prospectare_casute_zi`). */
export interface CasutaPeZile {
  adresa: string;
  domeniu: string;
  activa: boolean;
  total: number;
  peZi: Record<string, number>;
}

/**
 * Toate zilele cu emailuri, pe fiecare căsuță: de la prima zi cu trimiteri până azi,
 * cele mai noi primele. Căsuțele fără niciun email apar cu zero.
 */
export async function citesteCasutePeZile(azi: string): Promise<Result<{ zile: string[]; casute: CasutaPeZile[]; total: number }>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const [casute, randuri] = await Promise.all([
    client.from("prospectare_casute").select("adresa, domeniu, activa").order("domeniu").order("adresa"),
    toate<{ adresa: string; zi: string; trimise: number }>((from, to) =>
      client.from("prospectare_casute_zi").select("adresa, zi, trimise").gt("trimise", 0).order("zi").order("adresa").range(from, to) as unknown as PromiseLike<{
        data: { adresa: string; zi: string; trimise: number }[] | null;
        error: { code?: string; message?: string } | null;
      }>
    ),
  ]);
  if (casute.error) return failure(casute.error);
  if (!randuri.ok) return randuri;
  const pe = new Map<string, CasutaPeZile>();
  for (const c of (casute.data ?? []) as { adresa: string; domeniu: string; activa: boolean }[]) pe.set(c.adresa, { ...c, total: 0, peZi: {} });
  let prima: string | null = null;
  let total = 0;
  for (const r of randuri.data) {
    const c = pe.get(r.adresa) ?? pe.set(r.adresa, { adresa: r.adresa, domeniu: r.adresa.split("@")[1] ?? "", activa: true, total: 0, peZi: {} }).get(r.adresa)!;
    c.peZi[r.zi] = (c.peZi[r.zi] ?? 0) + r.trimise;
    c.total += r.trimise;
    total += r.trimise;
    if (!prima || r.zi < prima) prima = r.zi;
  }
  const zile: string[] = [];
  if (prima) {
    const d = new Date(`${azi}T12:00:00Z`);
    const stop = new Date(`${prima}T12:00:00Z`);
    for (; d >= stop; d.setUTCDate(d.getUTCDate() - 1)) zile.push(d.toISOString().slice(0, 10));
  }
  return { ok: true, data: { zile, casute: [...pe.values()], total } };
}

/** Toate emailurile trimise (activitatea de tip email), cele mai noi primele; opțional, doar de pe o căsuță. */
export async function citesteEmailuriTrimise(casuta?: string): Promise<Result<EmailTrimis[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const r = await toate<{ id: number; la: string; detalii: Record<string, unknown>; firma: FirmaMin | FirmaMin[] | null }>((from, to) => {
    let q = client.from("prospectare_activitate").select(`id, la, detalii, firma:prospectare_firme(${MIN_FIRMA})`).eq("tip", "email");
    if (casuta) q = q.eq("detalii->>casuta", casuta);
    return q.order("la", { ascending: false }).order("id", { ascending: false }).range(from, to) as unknown as PromiseLike<{
      data: { id: number; la: string; detalii: Record<string, unknown>; firma: FirmaMin | FirmaMin[] | null }[] | null;
      error: { code?: string; message?: string } | null;
    }>;
  }, 10000);
  if (!r.ok) return r;
  return {
    ok: true,
    data: cuFirma(r.data).map((e) => ({ id: e.id, la: e.la, casuta: typeof e.detalii?.casuta === "string" ? (e.detalii.casuta as string) : null, firma: e.firma })),
  };
}

/**
 * Site-urile construite: au trecut de „site gata” (inclusiv cele contactate), sunt de refăcut sau robotul
 * le-a terminat (ex. un duplicat, care stă la „Nu contacta”). `oprite` = cele construite, dar la „Nu contacta” / respinse.
 */
export interface SiteuriConstruite {
  total: number;
  gata: number;
  contactate: number;
  de_refacut: number;
  oprite: number;
}

const ETAPE_CU_SITE = "site_gata,email_trimis,whatsapp_trimis,sunat,interesat,client";
/** Statusurile din auto-web-rebuilder (importate în date_extra.status_robot) la care site-ul există. */
const STATUS_ROBOT_CU_SITE = "gata,de_verificat,aprobat,trimis,refacere";
const ARE_SITE = `etapa.in.(${ETAPE_CU_SITE}),de_refacut.is.true,link_demo.not.is.null,email_la.not.is.null,whatsapp_la.not.is.null,telefon_la.not.is.null,date_extra->>status_robot.in.(${STATUS_ROBOT_CU_SITE})`;

export async function citesteSiteuriConstruite(): Promise<Result<SiteuriConstruite>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const numara = () => client.from("prospectare_firme").select("id", { count: "exact", head: true });
  const [total, gata, contactate, deRefacut, oprite] = await Promise.all([
    // Un site construit lasă urme: etapa, „de refăcut”, linkul demo, un canal folosit (contactul pleacă doar cu site gata) sau statusul robotului.
    numara().or(ARE_SITE),
    numara().eq("etapa", "site_gata"),
    numara().or("email_la.not.is.null,whatsapp_la.not.is.null,telefon_la.not.is.null"),
    numara().eq("de_refacut", true).not("etapa", "in", `(${ETAPE_CU_SITE},nu_contacta,respins)`),
    numara().in("etapa", ["nu_contacta", "respins"]).is("email_la", null).is("whatsapp_la", null).is("telefon_la", null).or(ARE_SITE),
  ]);
  for (const r of [total, gata, contactate, deRefacut, oprite]) if (r.error) return failure(r.error);
  return {
    ok: true,
    data: { total: total.count ?? 0, gata: gata.count ?? 0, contactate: contactate.count ?? 0, de_refacut: deRefacut.count ?? 0, oprite: oprite.count ?? 0 },
  };
}

type FirmaMin = RaspunsEmail["firma"];

/** Supabase dă relația ca obiect sau ca listă: o aducem la obiect și scoatem rândurile fără firmă. */
function cuFirma<T extends { firma: FirmaMin | FirmaMin[] | null }>(rows: T[]): (Omit<T, "firma"> & { firma: FirmaMin })[] {
  const out: (Omit<T, "firma"> & { firma: FirmaMin })[] = [];
  for (const r of rows) {
    const firma = Array.isArray(r.firma) ? r.firma[0] : r.firma;
    if (firma) out.push({ ...r, firma });
  }
  return out;
}

export async function citesteEmailuriAzi(inceputAzi: string): Promise<Result<EmailTrimis[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_activitate")
    .select(`id, la, detalii, firma:prospectare_firme(${MIN_FIRMA})`)
    .eq("tip", "email")
    .gte("la", inceputAzi)
    .order("la", { ascending: false })
    .limit(500);
  if (error) return failure(error);
  return {
    ok: true,
    data: cuFirma((data ?? []) as unknown as { id: number; la: string; detalii: Record<string, unknown>; firma: FirmaMin | FirmaMin[] | null }[]).map((r) => ({
      id: r.id,
      la: r.la,
      casuta: typeof r.detalii?.casuta === "string" ? (r.detalii.casuta as string) : null,
      firma: r.firma,
    })),
  };
}

export async function citesteRaspunsuri(de: string): Promise<Result<RaspunsEmail[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_activitate")
    .select(`id, la, detalii, firma:prospectare_firme(${MIN_FIRMA})`)
    .eq("tip", "raspuns")
    .gte("la", de)
    .order("la", { ascending: false })
    .limit(300);
  if (error) return failure(error);
  return {
    ok: true,
    data: cuFirma((data ?? []) as unknown as { id: number; la: string; detalii: Record<string, unknown>; firma: FirmaMin | FirmaMin[] | null }[]).map((r) => {
      const tip = String(r.detalii?.tip ?? "altul");
      return {
        id: r.id,
        la: r.la,
        tip: (["pozitiv", "nu", "automat"].includes(tip) ? tip : "altul") as RaspunsEmail["tip"],
        extras: typeof r.detalii?.extras === "string" ? (r.detalii.extras as string) : null,
        casuta: typeof r.detalii?.casuta === "string" ? (r.detalii.casuta as string) : null,
        firma: r.firma,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Activitate recentă și roboți
// ---------------------------------------------------------------------------

export type ActivitateCuFirma = Activitate & { firma: FirmaMin };

export async function citesteActivitateRecenta(limit = 20): Promise<Result<ActivitateCuFirma[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_activitate")
    .select(`id, firma_id, tip, canal, autor, detalii, la, firma:prospectare_firme(${MIN_FIRMA})`)
    .order("la", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) return failure(error);
  return { ok: true, data: cuFirma((data ?? []) as unknown as (Activitate & { firma: FirmaMin | FirmaMin[] | null })[]) as ActivitateCuFirma[] };
}

/** Sesiunile ordonate după nume, cu numerele în ordinea lor („2” înaintea lui „10”). */
const dupaSesiune = (a: { sesiune: string }, b: { sesiune: string }) => a.sesiune.localeCompare(b.sesiune, "ro", { numeric: true });

export async function citesteDispozitive(): Promise<Result<Dispozitiv[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const [disp, rez, stat, ses, statSes] = await Promise.all([
    client.from("prospectare_dispozitive").select("id, nume, proprietar, activ, ultima_activitate, creat_la, ce_face, ce_face_detaliu, ce_face_la").order("creat_la", { ascending: true }),
    client.from("prospectare_rezervari").select("dispozitiv_id, sesiune, tip_lucru, expira_la, luat_la, firma:prospectare_firme(id, nr, nume)").gt("expira_la", new Date().toISOString()).order("luat_la", { ascending: true }),
    client.rpc("prospectare_statistici_roboti"),
    // Migrarea 38: sesiunile fiecărui robot și site-urile fiecărei sesiuni.
    client.from("prospectare_sesiuni").select("dispozitiv_id, sesiune, ultima_activitate, ce_face, ce_face_detaliu, ce_face_la").order("ultima_activitate", { ascending: false }).limit(500),
    client.rpc("prospectare_statistici_sesiuni"),
  ]);
  if (disp.error) return failure(disp.error);
  if (rez.error) return failure(rez.error);
  if (stat.error) return failure(stat.error);
  if (ses.error) return failure(ses.error);
  if (statSes.error) return failure(statSes.error);
  const cheie = (d: string, s: string) => `${d}|${s}`;
  const curent = new Map<string, FirmaInLucru>();
  const curentSesiune = new Map<string, FirmaInLucru>();
  for (const r of (rez.data ?? []) as unknown as { dispozitiv_id: string; sesiune: string; tip_lucru: string; expira_la: string; firma: { id: string; nr: number; nume: string } | { id: string; nr: number; nume: string }[] | null }[]) {
    const f = Array.isArray(r.firma) ? r.firma[0] : r.firma;
    if (!f) continue;
    const inLucru = { id: f.id, nr: f.nr, nume: f.nume, expira_la: r.expira_la, tip_lucru: r.tip_lucru };
    if (!curent.has(r.dispozitiv_id)) curent.set(r.dispozitiv_id, inLucru);
    if (!curentSesiune.has(cheie(r.dispozitiv_id, r.sesiune ?? "1"))) curentSesiune.set(cheie(r.dispozitiv_id, r.sesiune ?? "1"), inLucru);
  }
  const peRobot = new Map(((stat.data ?? []) as { dispozitiv_id: string; azi: number; total: number }[]).map((s) => [s.dispozitiv_id, s]));
  const peSesiune = new Map(((statSes.data ?? []) as { dispozitiv_id: string; sesiune: string; azi: number; total: number }[]).map((s) => [cheie(s.dispozitiv_id, s.sesiune), s]));
  const sesiuni = new Map<string, SesiuneRobot[]>();
  for (const s of (ses.data ?? []) as (Omit<SesiuneRobot, "firma_curenta" | "site_uri_azi" | "site_uri_total"> & { dispozitiv_id: string })[]) {
    const { dispozitiv_id, ...rest } = s;
    const k = cheie(dispozitiv_id, s.sesiune);
    const lista = sesiuni.get(dispozitiv_id) ?? [];
    lista.push({ ...rest, firma_curenta: curentSesiune.get(k) ?? null, site_uri_azi: Number(peSesiune.get(k)?.azi ?? 0), site_uri_total: Number(peSesiune.get(k)?.total ?? 0) });
    sesiuni.set(dispozitiv_id, lista);
  }
  for (const lista of sesiuni.values()) lista.sort(dupaSesiune);
  return {
    ok: true,
    data: ((disp.data ?? []) as Omit<Dispozitiv, "firma_curenta" | "sesiuni" | "site_uri_azi" | "site_uri_total">[]).map((d) => ({
      ...d,
      firma_curenta: curent.get(d.id) ?? null,
      sesiuni: sesiuni.get(d.id) ?? [],
      site_uri_azi: Number(peRobot.get(d.id)?.azi ?? 0),
      site_uri_total: Number(peRobot.get(d.id)?.total ?? 0),
    })),
  };
}

/** Conturile de WhatsApp din Setări, în ordinea lor (și cele dezactivate). */
export async function citesteConturiWhatsapp(): Promise<Result<ContWhatsapp[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_conturi_whatsapp")
    .select("id, nume, telefon, limita_zi, activ, ordine, titular, actualizat_la, actualizat_de")
    .order("ordine", { ascending: true })
    .order("id", { ascending: true });
  if (error) return failure(error);
  return { ok: true, data: (data ?? []) as ContWhatsapp[] };
}

const CANALE_ORDINE: Canal[] = ["whatsapp", "email", "telefon"];

/** Canalele (Setări): active sau suspendate, cu motivul. Un canal fără rând e activ. */
export async function citesteCanale(): Promise<Result<CanalStare[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.from("prospectare_canale").select("canal, activ, motiv, schimbat_la, schimbat_de");
  if (error) return failure(error);
  const pe = new Map(((data ?? []) as CanalStare[]).map((c) => [c.canal, c]));
  return {
    ok: true,
    data: CANALE_ORDINE.map((canal) => pe.get(canal) ?? { canal, activ: true, motiv: null, schimbat_la: new Date(0).toISOString(), schimbat_de: null }),
  };
}

/**
 * Terminalele pentru „Alocă pentru construcție”: sesiunile care s-au raportat vreodată (migrarea 38) și numele
 * folosite deja în liste, fiecare cu câte firme are încă de construit.
 */
export async function citesteTerminale(): Promise<Result<Terminal[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const [ses, alocate] = await Promise.all([
    client.from("prospectare_sesiuni").select("sesiune, ultima_activitate, robot:prospectare_dispozitive(nume)").order("ultima_activitate", { ascending: false }).limit(500),
    toate<{ alocat_lui: string; etapa: Etapa; link_demo: string | null; demo_verificat: boolean; evaluare: string | null }>((from, to) =>
      client
        .from("prospectare_firme")
        .select("alocat_lui, etapa, link_demo, demo_verificat, evaluare")
        .not("alocat_lui", "is", null)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: { alocat_lui: string; etapa: Etapa; link_demo: string | null; demo_verificat: boolean; evaluare: string | null }[] | null;
        error: { code?: string; message?: string } | null;
      }>
    ),
  ]);
  if (ses.error) return failure(ses.error);
  if (!alocate.ok) return alocate;
  const pe = new Map<string, Terminal>();
  for (const s of (ses.data ?? []) as unknown as { sesiune: string; ultima_activitate: string; robot: { nume: string } | { nume: string }[] | null }[]) {
    if (pe.has(s.sesiune)) continue;
    const robot = Array.isArray(s.robot) ? s.robot[0] : s.robot;
    pe.set(s.sesiune, { nume: s.sesiune, robot: robot?.nume ?? null, ultima_activitate: s.ultima_activitate, de_construit: 0 });
  }
  for (const f of alocate.data) {
    const t = pe.get(f.alocat_lui) ?? pe.set(f.alocat_lui, { nume: f.alocat_lui, robot: null, ultima_activitate: null, de_construit: 0 }).get(f.alocat_lui)!;
    const deConstruit = (f.etapa === "cercetat" || f.etapa === "site_in_lucru") && !(f.link_demo && f.demo_verificat) && f.evaluare !== "respinsa";
    if (deConstruit) t.de_construit += 1;
  }
  return { ok: true, data: [...pe.values()].sort((a, b) => a.nume.localeCompare(b.nume, "ro", { numeric: true })) };
}

/** Lacătul de publicare (migrarea 39): cine îl ține acum. `null` = liber (sau expirat). */
export async function citesteLacatPublicare(): Promise<Result<LacatPublicare | null>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.from("prospectare_lacate").select("sesiune, luat_la, batut_la, robot:prospectare_dispozitive(nume)").eq("cheie", "publicare").maybeSingle();
  if (error) return failure(error);
  const l = data as { sesiune: string | null; luat_la: string | null; batut_la: string | null; robot: { nume: string } | { nume: string }[] | null } | null;
  if (!l?.batut_la || Date.now() - Date.parse(l.batut_la) > 30 * 60 * 1000) return { ok: true, data: null };
  const robot = Array.isArray(l.robot) ? l.robot[0] : l.robot;
  return { ok: true, data: { robot: robot?.nume ?? null, sesiune: l.sesiune, din: l.luat_la, batut_la: l.batut_la } };
}

/** Tabla comună de nișe: rezervate întâi, apoi libere, apoi terminate. */
export async function citesteNise(): Promise<Result<Nisa[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_nise")
    .select("id, nisa, zona, status, dispozitiv_id, sesiune, rezervata_la, semn_la, terminata_la, gasite, eligibile, respinse, nota, creat_la, creat_de, robot:prospectare_dispozitive(nume)")
    .order("actualizat_la", { ascending: false })
    .limit(1000);
  if (error) return failure(error);
  const acum = Date.now();
  const ordine: Record<NisaStatus, number> = { in_cercetare: 0, rezervata: 1, libera: 2, terminata: 3 };
  const nise = ((data ?? []) as unknown as (Omit<Nisa, "dispozitiv" | "expirata"> & { robot: { nume: string } | { nume: string }[] | null })[]).map((n) => {
    const robot = Array.isArray(n.robot) ? n.robot[0] : n.robot;
    const semn = n.semn_la ?? n.rezervata_la;
    const ocupata = n.status === "rezervata" || n.status === "in_cercetare";
    const { robot: _r, ...rest } = n;
    void _r;
    return { ...rest, dispozitiv: robot?.nume ?? null, expirata: ocupata && (!semn || acum - Date.parse(semn) > 24 * 3600 * 1000) } as Nisa;
  });
  nise.sort((a, b) => (a.expirata ? 2 : ordine[a.status]) - (b.expirata ? 2 : ordine[b.status]));
  return { ok: true, data: nise };
}

/** Ziua de azi și începutul ei, la București (ca în bază). */
export function aziBucuresti(now = new Date()): { azi: string; inceputAzi: string } {
  const azi = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bucharest" }).format(now);
  // Ora României la miezul nopții: diferența față de UTC în acea zi (2 sau 3 ore).
  const probe = new Date(`${azi}T12:00:00Z`);
  const oraRo = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", hourCycle: "h23" }).format(probe));
  const decalaj = oraRo - 12;
  const inceput = new Date(Date.UTC(Number(azi.slice(0, 4)), Number(azi.slice(5, 7)) - 1, Number(azi.slice(8, 10)), -decalaj));
  return { azi, inceputAzi: inceput.toISOString() };
}

// ---------------------------------------------------------------------------
// Distribuția pe canale (migrarea 35)
// ---------------------------------------------------------------------------

/**
 * Ciclul de azi (00:00): îl rulează cronul din Supabase; dacă n-a rulat, îl pornește prima
 * citire de după 00:00. Paginile cu programări îl cer înainte să citească.
 */
export async function asiguraCiclu(): Promise<Result<CicluZi>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_asigura_ciclu");
  if (error) return failure(error);
  return { ok: true, data: data as CicluZi };
}

export async function citesteRezumatDistributie(): Promise<Result<RezumatDistributie>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_rezumat_distributie");
  if (error) return failure(error);
  return { ok: true, data: data as RezumatDistributie };
}

export async function citesteOptiuniDistributie(): Promise<Result<OptiuniDistributie>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.rpc("prospectare_optiuni_distributie");
  if (error) return failure(error);
  return { ok: true, data: data as OptiuniDistributie };
}

/** Firmele din rezervă care pot merge pe canal, cu filtrele dialogului „Programează”, cele mai vechi primele. */
export async function citesteProgramabile(canal: CanalProgramare, filtre: FiltreProgramare, limit = 200, offset = 0): Promise<Result<{ total: number; firme: FirmaProgramabila[] }>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const curate = Object.fromEntries(Object.entries(filtre).filter(([, v]) => typeof v === "string" && v.trim() !== ""));
  const { data, error } = await client.rpc("prospectare_programabile", { p_canal: canal, p_filtre: curate, p_limit: limit, p_offset: offset });
  if (error) return failure(error);
  return { ok: true, data: data as { total: number; firme: FirmaProgramabila[] } };
}

/**
 * Programările unui canal în zilele date (cu firma), în ordinea în care pleacă: de la cel mai mic număr de site.
 * `restante`: și cele netrimise din zilele dinaintea primei zile cerute (migrarea 39: nu se mai eliberează la 00:00).
 * `cuDateExtra`: firma vine cu `date_extra` (mesajul WhatsApp: problema și punctele).
 */
export async function citesteProgramari(
  canal: CanalProgramare,
  zile: string[],
  stari: StareProgramare[] = ["programata", "folosita"],
  optiuni: { restante?: boolean; cuDateExtra?: boolean } = {}
): Promise<Result<ProgramareCuFirma[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const coloane = `id, firma_id, canal, zi, sursa, casuta, cont_whatsapp, utilizator, stare, zi_ceruta, creat_la, creat_de, inchis_la, motiv, firma:prospectare_firme(${COLOANE_FIRMA}${optiuni.cuDateExtra ? ", date_extra" : ""})`;
  const prima = [...zile].sort()[0];
  const r = await toate<ProgramareCuFirma>((from, to) => {
    const q = client.from("prospectare_programari").select(coloane).eq("canal", canal);
    // Restanțele: netrimise din zilele dinainte, plus cele trimise azi (contorul și „Trimise azi”).
    const filtrat = optiuni.restante && prima
      ? q.or(
          `and(zi.in.(${zile.join(",")}),stare.in.(${stari.join(",")})),and(zi.lt.${prima},stare.eq.programata),and(zi.lt.${prima},stare.eq.folosita,inchis_la.gte.${inceputAziBucuresti()})`
        )
      : q.in("zi", zile).in("stare", stari);
    return filtrat.order("zi", { ascending: true }).order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{
      data: ProgramareCuFirma[] | null;
      error: { code?: string; message?: string } | null;
    }>;
  });
  if (!r.ok) return r;
  const out: ProgramareCuFirma[] = [];
  for (const p of r.data) {
    const firma = Array.isArray(p.firma) ? (p.firma as unknown as FirmaRand[])[0] : p.firma;
    if (firma) out.push({ ...p, firma });
  }
  // În fiecare zi, de la cel mai mic număr de site (migrarea 37), ca robotul de email și lista de WhatsApp.
  const nrSite = (p: ProgramareCuFirma) => p.firma.nr_site ?? Number.MAX_SAFE_INTEGER;
  out.sort((a, b) => a.zi.localeCompare(b.zi) || nrSite(a) - nrSite(b) || a.id - b.id);
  return { ok: true, data: out };
}

/** Restanțele unui canal (migrarea 39): programate în zilele dinaintea zilei `azi` și netrimise. Doar id-ul și ziua. */
export async function citesteRestante(canal: CanalProgramare, azi: string): Promise<Result<{ id: number; zi: string }[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client.from("prospectare_programari").select("id, zi").eq("canal", canal).eq("stare", "programata").lt("zi", azi).order("zi").limit(1000);
  if (error) return failure(error);
  return { ok: true, data: (data ?? []) as { id: number; zi: string }[] };
}

/** Programările viitoare (de mâine încolo) ale unui canal: se pot anula până în ziua lor. */
export async function citesteProgramariViitoare(canal: CanalProgramare, deLa: string): Promise<Result<ProgramareCuFirma[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_programari")
    .select(`id, firma_id, canal, zi, sursa, casuta, cont_whatsapp, utilizator, stare, zi_ceruta, creat_la, creat_de, inchis_la, motiv, firma:prospectare_firme(${COLOANE_FIRMA})`)
    .eq("canal", canal)
    .eq("stare", "programata")
    .gte("zi", deLa)
    .order("zi", { ascending: true })
    .order("id", { ascending: true })
    .limit(1000);
  if (error) return failure(error);
  const out: ProgramareCuFirma[] = [];
  for (const p of (data ?? []) as unknown as ProgramareCuFirma[]) {
    const firma = Array.isArray(p.firma) ? (p.firma as unknown as FirmaRand[])[0] : p.firma;
    if (firma) out.push({ ...p, firma });
  }
  return { ok: true, data: out };
}

/** Programările unei firme (fișa): cea activă și ultimele închise. */
export async function citesteProgramariFirma(firmaId: string): Promise<Result<Programare[]>> {
  const client = db();
  if (!client) return { ok: false, message: NO_DB };
  const { data, error } = await client
    .from("prospectare_programari")
    .select("id, firma_id, canal, zi, sursa, casuta, cont_whatsapp, utilizator, stare, zi_ceruta, creat_la, creat_de, inchis_la, motiv")
    .eq("firma_id", firmaId)
    .order("creat_la", { ascending: false })
    .limit(20);
  if (error) return failure(error);
  return { ok: true, data: (data ?? []) as Programare[] };
}

/** Ziua de mâine în ora României (AAAA-LL-ZZ). */
export function maineBucuresti(azi: string): string {
  const d = new Date(`${azi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

