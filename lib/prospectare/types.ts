/**
 * Formele datelor Prospectare, cum le citesc paginile (rândurile din
 * tabelele `prospectare_*`, cu numele coloanelor din bază). Fără importuri de
 * server: se pot folosi și în componentele client.
 */

export const ETAPE_IDS = [
  "cercetat",
  "site_in_lucru",
  "site_gata",
  "email_trimis",
  "whatsapp_trimis",
  "sunat",
  "interesat",
  "client",
  "nu_contacta",
  "respins",
] as const;
export type Etapa = (typeof ETAPE_IDS)[number];

export const CANALE_IDS = ["email", "whatsapp", "telefon"] as const;
export type Canal = (typeof CANALE_IDS)[number];

export const REZULTATE_IDS = ["nu_raspunde", "interesat", "nu_vrea", "suna_inapoi", "numar_gresit", "trimis"] as const;
export type Rezultat = (typeof REZULTATE_IDS)[number];

export const UTILIZATORI_IDS = ["stefan", "vladut"] as const;
export type Utilizator = (typeof UTILIZATORI_IDS)[number];

export interface Firma {
  id: string;
  /** Numărul de cercetare (al robotului). */
  nr: number;
  /**
   * Numărul site-ului (migrarea 37): crescător, fără goluri, dat de bază o singură dată, când site-ul
   * e terminat și publicat (link demo verificat). `null` cât firma n-are site publicat.
   */
  nr_site: number | null;
  /** Rândul în tabelul Firme: 1 = cu site, necontactată; 2 = cu site, contactată sau închisă; 3 = fără site; 0 = respinsă (nu apare). */
  grupa_tabel: 0 | 1 | 2 | 3;
  nume: string;
  domeniu: string;
  site_vechi: string | null;
  nisa: string | null;
  oras: string | null;
  judet: string | null;
  scor: number | null;
  telefon: string | null;
  este_mobil: boolean;
  email: string | null;
  persoana_contact: string | null;
  etapa: Etapa;
  /** Când a primit emailul (o singură dată). */
  email_la: string | null;
  /** Când a primit mesajul pe WhatsApp (o singură dată) și de pe ce cont. */
  whatsapp_la: string | null;
  whatsapp_cont: number | null;
  /** Când a intrat în „Apeluri azi”; se golește la 00:00 dacă n-a fost sunată, la „Nu răspunde” și la „Număr greșit”. */
  telefon_la: string | null;
  /** Al doilea canal permis de un admin din fișă (cu motiv); se consumă când e folosit. */
  canal_permis: Canal | null;
  canal_permis_motiv: string | null;
  canal_permis_la: string | null;
  canal_permis_de: string | null;
  /** Evaluarea robotului: eligibilă sau respinsă (cu motiv și scor). */
  evaluare: "eligibila" | "respinsa" | null;
  evaluare_motiv: string | null;
  evaluat_la: string | null;
  /** Calculatorul (robotul) care a evaluat firma. */
  evaluat_de: string | null;
  nisa_id: number | null;
  link_demo: string | null;
  captura_url: string | null;
  lot: string | null;
  slug: string | null;
  de_refacut: boolean;
  /** Când s-a terminat site-ul demo (ordinea distribuției: cele mai vechi primele). */
  site_gata_la: string | null;
  /** Calculatorul (robotul) care a construit site-ul. */
  construit_de: string | null;
  /** Linkul demo e publicat și verificat: doar așa intră firma în distribuție. */
  demo_verificat: boolean;
  /** „Număr greșit” la apel: firma merge doar pe email. */
  telefon_gresit: boolean;
  /** De câte ori n-a răspuns la telefon (nu e contact; firma se întoarce în distribuție). */
  apel_incercari: number;
  nota: string | null;
  /** Terminalul care construiește firma (lista de construcție, migrarea 39): ex. „stefan-1”. */
  alocat_lui: string | null;
  alocat_la: string | null;
  alocat_de: string | null;
  /** Mesajul WhatsApp gata scris al firmei (migrarea 41), cu {nume_titular} și {link_demo}; null = pleacă șablonul din Setări. */
  mesaj_whatsapp: string | null;
  mesaj_la: string | null;
  mesaj_de: string | null;
  /** Scris sau corectat de om: robotul nu-l mai înlocuiește. */
  mesaj_editat: boolean;
  sablon_folosit: string | null;
  /** Telefonul fix păstrat când s-a găsit mobilul (`date_extra.telefon_fix`). */
  telefon_fix: string | null;
  /** Când s-a urcat captura demo-ului; null = fără captură. Se vede la /admin/prospectare/captura/<id>. */
  captura_la: string | null;
  /** Când s-a uitat robotul ultima oară la site-ul vechi. */
  site_verificat_la: string | null;
  /** Designul demo-ului (migrarea 40). */
  design: string | null;
  /** Ținută deoparte din trimiterea pe WhatsApp, cu motiv (migrarea 40). */
  tinuta_cod: string | null;
  tinuta_motiv: string | null;
  tinuta_la: string | null;
  tinuta_de: string | null;
  date_extra: Record<string, unknown>;
  creat_la: string;
  actualizat_la: string;
}

/** Firma fără `date_extra` (lista mare din tabel nu o aduce). */
export type FirmaRand = Omit<Firma, "date_extra" | "mesaj_whatsapp" | "mesaj_la" | "mesaj_de" | "mesaj_editat" | "sablon_folosit">;

export interface Activitate {
  id: number;
  firma_id: string;
  tip: string;
  canal: Canal | null;
  autor: string;
  detalii: Record<string, unknown>;
  la: string;
}

export interface ListaRand {
  id: number;
  data: string;
  utilizator: Utilizator;
  canal: "telefon";
  firma_id: string;
  rezultat: Rezultat | null;
  incercari: number;
  suna_inapoi_la: string | null;
  nota: string | null;
}

/** Un rând din lista zilei, cu firma lui. */
export interface ListaCuFirma extends ListaRand {
  firma: FirmaRand;
}

export interface Casuta {
  adresa: string;
  domeniu: string;
  limita_zi: number | null;
  incalzire_activa: boolean;
  activa: boolean;
  /** Ziua de azi (din `prospectare_casute_zi`), zero dacă n-a trimis nimic. */
  trimise_azi: number;
  limita_azi: number | null;
  limita_atinsa_la: string | null;
  bounce_azi: number;
  raspunsuri_azi: number;
}

export interface ZiCasute {
  zi: string;
  trimise: number;
  raspunsuri: number;
  bounce: number;
}

/** O firmă rezervată acum (rezervare neexpirată). */
export interface FirmaInLucru {
  id: string;
  nr: number;
  nume: string;
  expira_la: string;
  tip_lucru: string;
}

/**
 * O sesiune (terminal) a robotului (migrarea 38): același token, mai multe sesiuni în paralel.
 * Fiecare are firma ei în lucru, nișa ei și sarcina ei.
 */
export interface SesiuneRobot {
  sesiune: string;
  ultima_activitate: string;
  ce_face: "cercetare" | "constructie" | "trimitere" | null;
  ce_face_detaliu: string | null;
  ce_face_la: string | null;
  firma_curenta: FirmaInLucru | null;
  site_uri_azi: number;
  site_uri_total: number;
}

export interface Dispozitiv {
  id: string;
  nume: string;
  proprietar: string;
  activ: boolean;
  ultima_activitate: string | null;
  creat_la: string;
  /** Firma rezervată acum (rezervare neexpirată), dacă are; cu mai multe sesiuni, prima. */
  firma_curenta: FirmaInLucru | null;
  /** Sesiunile cunoscute, cele mai recente primele (gol: robot fără cereri de la migrarea 38). */
  sesiuni: SesiuneRobot[];
  site_uri_azi: number;
  site_uri_total: number;
  /** Ce face acum: cercetare (pe o nișă), construcție (o firmă) sau trimitere (emailuri). */
  ce_face: "cercetare" | "constructie" | "trimitere" | null;
  ce_face_detaliu: string | null;
  ce_face_la: string | null;
}

/** Un cont de WhatsApp de pe care se trimite (din Setări). */
export interface ContWhatsapp {
  id: number;
  nume: string;
  telefon: string;
  /** Vechi: nu se mai folosește (migrarea 41, fără limită pe zi). */
  limita_zi: number;
  activ: boolean;
  ordine: number;
  /** Titularul contului ({nume_titular} în mesaj): Cont 1 = Ștefan, Cont 2 = Vlăduț, Cont 3 = Vlad. */
  titular: string | null;
  actualizat_la: string;
  actualizat_de: string | null;
}

/** Un canal de contact, activ sau suspendat din Setări (migrarea 39). */
export interface CanalStare {
  canal: Canal;
  activ: boolean;
  motiv: string | null;
  schimbat_la: string;
  schimbat_de: string | null;
}

export const NISE_STATUS_IDS = ["libera", "rezervata", "in_cercetare", "terminata"] as const;
export type NisaStatus = (typeof NISE_STATUS_IDS)[number];

/** O nișă de pe tabla comună a roboților (nișă + zonă). */
export interface Nisa {
  id: number;
  nisa: string;
  zona: string;
  status: NisaStatus;
  dispozitiv_id: string | null;
  /** Numele robotului care a rezervat-o. */
  dispozitiv: string | null;
  /** Sesiunea robotului care o are (migrarea 38). */
  sesiune: string | null;
  rezervata_la: string | null;
  semn_la: string | null;
  terminata_la: string | null;
  gasite: number;
  eligibile: number;
  respinse: number;
  nota: string | null;
  creat_la: string;
  creat_de: string | null;
  /** Rezervată, dar fără semn de viață de 24 de ore: alt robot o poate prelua. */
  expirata: boolean;
}

export type DeschideWhatsapp = "laptop" | "telefon";

/** Un șablon cu nume, din Setări (migrarea 41): modelul după care se scriu mesajele firmelor. */
export interface SablonMesaj {
  id: number;
  nume: string;
  text: string;
  actualizat_la: string;
  actualizat_de: string | null;
}

export interface Setari {
  incercari_max: number;
  /** Vechi: limitele pe cont stau acum în `prospectare_conturi_whatsapp`. */
  whatsapp_pe_cont: Record<string, number>;
  rezervare_ore: number;
  /** Scorul minim pentru coada comună de construcție. */
  scor_minim_constructie: number;
  /** Plafonul de încălzire: câte emailuri pe zi pe o căsuță fără limită proprie. */
  email_plafon_casuta: number;
  /** Câte apeluri pe zi, pe om, la programarea manuală. */
  apeluri_pe_zi: number;
  cereri_pe_minut: number;
  sablon_whatsapp_primul: string;
  sablon_whatsapp_dupa_apel: string;
  sablon_script_apel: string;
  /** Unde se deschide WhatsApp la „Trimite”: WhatsApp Web (laptop) sau aplicația (telefon). */
  whatsapp_deschide: DeschideWhatsapp;
  /** Ordinea listei de trimis, după data site-ului gata. */
  whatsapp_ordine: "vechi" | "noi";
  actualizat_la: string;
  actualizat_de: string | null;
}

/** Un răspuns la email, din activitate (`tip = 'raspuns'`). */
export interface RaspunsEmail {
  id: number;
  firma: Pick<FirmaRand, "id" | "nr" | "nume" | "domeniu" | "etapa" | "persoana_contact" | "oras">;
  tip: "pozitiv" | "nu" | "automat" | "altul";
  extras: string | null;
  casuta: string | null;
  la: string;
}

/** Un email trimis azi, din activitate (`tip = 'email'`). */
export interface EmailTrimis {
  id: number;
  firma: Pick<FirmaRand, "id" | "nr" | "nume" | "domeniu" | "etapa">;
  casuta: string | null;
  la: string;
}

// ---------------------------------------------------------------------------
// Distribuția pe canale (migrarea 35)
// ---------------------------------------------------------------------------

export type CanalProgramare = "email" | "whatsapp" | "telefon";
export type StareProgramare = "programata" | "folosita" | "eliberata" | "anulata";

/** O programare: firma pe un canal, într-o zi (automată la 00:00 sau manuală). */
export interface Programare {
  id: number;
  firma_id: string;
  canal: CanalProgramare;
  zi: string;
  sursa: "automat" | "manual";
  casuta: string | null;
  cont_whatsapp: number | null;
  utilizator: Utilizator | null;
  stare: StareProgramare;
  zi_ceruta: string | null;
  creat_la: string;
  creat_de: string;
  inchis_la: string | null;
  motiv: string | null;
}

/** O firmă din rezervă, pentru dialogul „Programează”. */
export interface FirmaProgramabila {
  id: string;
  nr: number;
  nume: string;
  domeniu: string;
  oras: string | null;
  nisa: string | null;
  lot: string | null;
  construit_de: string | null;
  site_gata_la: string | null;
  email: string | null;
  telefon: string | null;
  este_mobil: boolean;
  link_demo: string | null;
}

export interface FiltreProgramare {
  lot?: string;
  construit_de?: string;
  nisa?: string;
  oras?: string;
  gata_de?: string;
  gata_pana?: string;
  cauta?: string;
}

export interface OptiuniDistributie {
  loturi: { v: string; n: number; ultima: string | null }[];
  constructori: { v: string; n: number }[];
  nise: { v: string; n: number }[];
  orase: { v: string; n: number }[];
  gata_de: string | null;
  gata_pana: string | null;
}

/** Rezultatul unei programări manuale. */
export interface RezultatProgramare {
  programate: number;
  pe_zile: Record<string, number>;
  mutate: number;
  ultima_zi: string | null;
  refuzate: { nr: number; nume: string; motiv: string }[];
  avertisment: string | null;
}

export interface CicluZi {
  zi: string;
  rulat_la: string;
  eliberate: { email: number; whatsapp: number; telefon: number };
  programate: { email: { manual: number; automat: number }; whatsapp: { manual: number; automat: number }; telefon: { manual: number } };
  mutate: number;
  anulate: number;
  suna_inapoi: number;
  rezerva: number;
  /** Din migrarea 39: nimic automat; netrimisele de pe email și WhatsApp rămân ca restanțe. */
  automat?: boolean;
  restante?: { email: number; whatsapp: number };
}

export interface RezumatDistributie {
  azi: string;
  maine: string;
  ciclu: CicluZi;
  programate_azi: { email: number; whatsapp: number; telefon: number; email_ramase: number; whatsapp_ramase: number };
  apeluri_azi: { total: number; sunate: number };
  programate_maine: { email: number; whatsapp: number; telefon: number };
  capacitate: { email: number; whatsapp: number; telefon: number; plafon_casuta: number };
  rezerva: { total: number; email: number; whatsapp: number; telefon: number };
  intoarse_la_00: { email: number; whatsapp: number; telefon: number };
  /** Programările netrimise din zilele trecute (migrarea 39). */
  restante?: { email: number; whatsapp: number; cea_mai_veche: string | null };
  canale?: Partial<Record<Canal, { activ: boolean; motiv: string | null }>>;
}

/** O programare cu firma ei (paginile Email, WhatsApp, Apeluri). WhatsApp-ul aduce și `date_extra` (problema, punctele). */
export type ProgramareCuFirma = Programare & { firma: FirmaRand & { date_extra?: Record<string, unknown> } };

// ---------------------------------------------------------------------------
// Distribuirea manuală și listele de construcție (migrarea 39)
// ---------------------------------------------------------------------------

export type OrdineDistribuire = "scor" | "recente";

/** Rezumatul „Distribuie” (proba) sau rezultatul ei. */
export interface RezultatDistribuire {
  proba: boolean;
  canal: CanalProgramare;
  zi: string;
  ordine: OrdineDistribuire;
  selectate: number;
  programate: number;
  pe_conturi: { cheie: string; nume: string; n: number; deja: number; limita: number; peste_limita: boolean }[];
  sarite: { id: string; nr: number; nr_site: number | null; nume: string; motiv: string }[];
  firme: { id: string; nr: number; nr_site: number | null; nume: string; scor: number | null; cont: string; fixat: boolean }[];
  avertismente: string[];
}

/** Rezumatul „Alocă pentru construcție” (proba) sau rezultatul ei. */
export interface RezultatAlocare {
  proba: boolean;
  selectate: number;
  alocate: number;
  pe_terminale: { terminal: string; n: number; deja: number }[];
  sarite: { id: string; nr: number; nume: string; motiv: string }[];
  firme: { id: string; nr: number; nume: string; scor: number | null; terminal: string; din: string | null }[];
}

/** Un terminal (sesiune de robot sau listă de construcție), cu câte firme are încă de construit. */
export interface Terminal {
  nume: string;
  /** Robotul (calculatorul) pe care a rulat ultima dată, dacă s-a raportat. */
  robot: string | null;
  ultima_activitate: string | null;
  de_construit: number;
}

/** Lacătul de publicare: cine îl ține și de când (null = liber). */
export interface LacatPublicare {
  robot: string | null;
  sesiune: string | null;
  din: string | null;
  batut_la: string | null;
}


// ---------------------------------------------------------------------------
// WhatsApp fără coadă (migrarea 41)
// ---------------------------------------------------------------------------

/** O firmă gata de trimis, din lista comună. */
export type FirmaDeTrimis = Pick<
  Firma,
  "id" | "nr" | "nume" | "oras" | "nisa" | "telefon" | "link_demo" | "persoana_contact" | "mesaj_whatsapp" | "captura_la" | "site_gata_la" | "site_verificat_la"
> & {
  /** Doar problema și punctele, pentru șablonul din Setări. */
  date_extra: Record<string, unknown>;
  /** Deschisă acum de cineva (`cheie` = fila care a deschis-o). */
  rezervare: { cont: number; cheie: string; expira_la: string } | null;
};

export type FirmaTrimisa = Pick<FirmaRand, "id" | "nr" | "nume" | "oras" | "telefon"> & { whatsapp_la: string; whatsapp_cont: number | null };

export interface PaginaWhatsapp {
  total: number;
  fara_mesaj: number;
  fara_captura: number;
  /** Site-ul vechi verificat acum mai mult de 30 de zile. */
  verificate_demult: number;
  firme: FirmaDeTrimis[];
  trimise_pe_cont: Record<string, number>;
  /** Ultimele 100 trimise azi, cele mai noi primele. */
  trimise: FirmaTrimisa[];
  /** Ținute deoparte, pe motive. */
  tinute: { cod: string; motiv: string; n: number }[];
  /** Site gata și mobil, dar programate pe email: nu intră în listă cât așteaptă acolo. */
  pe_alt_canal: number;
}
