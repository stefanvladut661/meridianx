"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Send } from "lucide-react";
import { anuleazaWhatsapp, elibereazaWhatsapp, rezervaWhatsapp, trimiteWhatsapp } from "@/app/(admin)/admin/prospectare/actions";
import { InlineNote } from "@/components/panou/ui/actions";
import { num } from "@/components/panou/ui/format";
import { btnClass, Card } from "@/components/panou/ui/primitives";
import { EmptyState } from "@/components/panou/ui/states";
import { linkWhatsApp, mesajFirma } from "@/lib/prospectare/contact";
import type { ContWhatsapp, DeschideWhatsapp, FirmaDeTrimis, FirmaTrimisa, PaginaWhatsapp } from "@/lib/prospectare/types";
import { cn } from "@/lib/utils";
import { PageHead } from "./page-head";
import { EroareCitire } from "./prezentare-eroare";
import { VcfButton } from "./vcf-button";
import { BaraTrimitere, type BaraWhatsapp } from "./whatsapp-bara";
import { pregatesteFereastra, WhatsAppRand, WhatsAppTrimisaRand } from "./whatsapp-card";
import { copiazaPoza, pregatestePoza } from "./whatsapp-poza";

/**
 * Pagina WhatsApp (migrarea 41): o singură listă, comună conturilor, cu toate firmele gata de trimis. Contul ales
 * sus hotărăște doar pe ce cont se marchează și cine semnează mesajul. „Trimite”, dintr-o apăsare: copiază
 * captura, deschide WhatsApp cu mesajul completat, marchează firma; rândul dispare. „Anulează” merge 2 minute.
 *
 * Ordinea contează: întâi clipboardul (după ce se deschide fila nouă, browserul îl refuză), apoi fereastra (după
 * răspunsul bazei ar fi blocată), apoi marcarea, abia la urmă adresa WhatsApp. Dacă baza refuză (a trimis-o
 * altcineva), fereastra se închide și nu pleacă nimic.
 */

/** Ce știe ecranul înaintea bazei, pe firmă (până când reîncărcarea spune același lucru). */
interface Locala {
  tip: "trimitere" | "trimisa" | "anulare" | "intoarsa";
  firma: Pick<FirmaTrimisa, "id" | "nr" | "nume" | "oras" | "telefon">;
  cont: number;
  la: string | null;
  reper: number;
}

/** Contul ales se ține minte pe dispozitiv. */
const CHEIE_CONT = "prospectare_whatsapp_cont_ales";
const CHEIE_FILA = "prospectare_whatsapp_fila";
const SETARI = "/admin/prospectare/setari";
const SETARI_CONTURI = `${SETARI}#conturi-whatsapp`;
/** Baza lasă anularea 2 minute; butonul dispare puțin mai devreme, ca cererea să nu ajungă după termen. */
const ANULARE_MS = 2 * 60 * 1000 - 5000;
/** O stare locală pe care baza n-o confirmă nici după atâta timp (a schimbat-o altcineva) cedează în fața bazei. */
const EXPIRA_MS = 20 * 1000;
const CONEXIUNE = "Conexiunea a căzut; nu știm dacă firma s-a marcat. Lista se reîncarcă: dacă e tot de trimis, reîncearcă.";
const BTN_SUS = "h-10 px-3.5 text-[14.5px] sm:h-8 sm:px-3 sm:text-[14px]";
const ZI_MS = 24 * 60 * 60 * 1000;

/** „1 firmă”, „5 firme”, „20 de firme”. */
const firme = (n: number): string => (n === 1 ? "1 firmă" : n !== 0 && (n % 100 >= 20 || n % 100 === 0) ? `${num(n)} de firme` : `${num(n)} firme`);

const fraza = (text: string): string => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function cu<K, V>(m: Map<K, V>, k: K, v: V): Map<K, V> {
  const n = new Map(m);
  n.set(k, v);
  return n;
}

function fara<K, V>(m: Map<K, V>, k: K): Map<K, V> {
  if (!m.has(k)) return m;
  const n = new Map(m);
  n.delete(k);
  return n;
}

export function WhatsAppScreen({
  azi,
  pagina,
  eroarePagina,
  cate,
  pas,
  conturi,
  eroareConturi,
  sablon,
  deschide,
  eroareSetari,
  suspendat = null,
}: {
  azi: string;
  pagina: PaginaWhatsapp | null;
  eroarePagina: string | null;
  /** Câte firme s-au cerut (lista crește cu „Arată încă”). */
  cate: number;
  pas: number;
  conturi: ContWhatsapp[] | null;
  eroareConturi: string | null;
  /** `sablon_whatsapp_primul` din Setări: pleacă la firmele fără mesajul lor. */
  sablon: string;
  deschide: DeschideWhatsapp;
  eroareSetari: string | null;
  /** WhatsApp-ul e suspendat din Setări: motivul ("" fără motiv); null = activ. */
  suspendat?: string | null;
}) {
  const router = useRouter();
  const [cont, setCont] = useState<number | null>(null);
  const [cheie, setCheie] = useState<string | null>(null);
  const [locale, setLocale] = useState<Map<string, Locala>>(() => new Map());
  const [erori, setErori] = useState<Map<string, string>>(() => new Map());
  const [deschisa, setDeschisa] = useState<string | null>(null);
  const [bara, setBara] = useState<BaraWhatsapp | null>(null);
  const [anunt, setAnunt] = useState("");
  const [trimiseDeschis, setTrimiseDeschis] = useState(false);
  const [acum, setAcum] = useState<number | null>(null);
  // Două apăsări rapide ar ajunge amândouă înainte de randare: a doua se oprește aici.
  const inCurs = useRef(new Set<string>());
  const butoane = useRef(new Map<string, HTMLButtonElement>());
  const comutatorTrimise = useRef<HTMLButtonElement>(null);
  const titluLista = useRef<HTMLHeadingElement>(null);
  const secventa = useRef(0);

  const anunta = useCallback((text: string) => setAnunt((vechi) => (vechi === text ? `${text} ` : text)), []);

  // ---- conturile ----------------------------------------------------------
  const active = (conturi ?? []).filter((c) => c.activ);
  const contAles = active.find((c) => c.id === cont) ?? (active.length === 1 ? active[0]! : null);
  const numeCont = (id: number | null): string => (id === null ? "cont necunoscut" : ((conturi ?? []).find((c) => c.id === id)?.nume ?? `Contul ${id}`));

  // ---- listele: ce spune baza, corectat cu ce s-a făcut aici între timp -------
  const trimiseBaza = pagina?.trimise ?? [];
  const inTrimise = new Set(trimiseBaza.map((t) => t.id));
  const contor = (id: number): number => {
    let n = pagina?.trimise_pe_cont[String(id)] ?? 0;
    for (const [firma, l] of locale) {
      if (l.cont !== id) continue;
      if ((l.tip === "trimitere" || l.tip === "trimisa") && !inTrimise.has(firma)) n++;
      if ((l.tip === "anulare" || l.tip === "intoarsa") && inTrimise.has(firma)) n--;
    }
    return Math.max(0, n);
  };
  const plecata = (id: string): boolean => {
    const tip = locale.get(id)?.tip;
    return tip === "trimitere" || tip === "trimisa";
  };
  const laAltcineva = (f: FirmaDeTrimis): boolean =>
    f.rezervare !== null && cheie !== null && f.rezervare.cheie !== cheie && acum !== null && Date.parse(f.rezervare.expira_la) > acum;
  const ramase = (pagina?.firme ?? []).filter((f) => !plecata(f.id));
  const deTrimis = ramase.filter((f) => !laAltcineva(f));
  const deschiseDeAltii = ramase.length - deTrimis.length;
  const total = Math.max(0, (pagina?.total ?? 0) - ((pagina?.firme.length ?? 0) - ramase.length));
  const trimise = [
    ...[...locale.values()].filter((l) => (l.tip === "trimitere" || l.tip === "trimisa") && !inTrimise.has(l.firma.id)).map((l) => ({ firma: l.firma, cont: l.cont as number | null, la: l.la, lucru: l.tip === "trimitere" ? ("trimitere" as const) : null })),
    ...trimiseBaza
      .filter((t) => locale.get(t.id)?.tip !== "intoarsa")
      .map((t) => ({ firma: t, cont: t.whatsapp_cont, la: t.whatsapp_la as string | null, lucru: locale.get(t.id)?.tip === "anulare" ? ("anulare" as const) : null })),
  ].sort((a, b) => (b.la ?? "9").localeCompare(a.la ?? "9"));
  const trimiseTotal = active.concat((conturi ?? []).filter((c) => !c.activ)).reduce((s, c) => s + contor(c.id), 0);
  const cheiePrimele = deTrimis
    .slice(0, 3)
    .filter((f) => f.captura_la)
    .map((f) => `${f.id}|${f.captura_la}`)
    .join(",");

  // ---- efecte ---------------------------------------------------------------
  // Citite după hidratare: serverul nu știe contul ales pe dispozitiv și nici fila.
  useEffect(() => {
    let fila: string | null = null;
    try {
      const salvat = Number(window.localStorage.getItem(CHEIE_CONT));
      if (salvat) setCont(salvat);
      fila = window.sessionStorage.getItem(CHEIE_FILA);
      if (!fila) window.sessionStorage.setItem(CHEIE_FILA, (fila = crypto.randomUUID()));
    } catch {
      /* stocarea poate fi blocată (navigare privată) */
    }
    setCheie(fila ?? crypto.randomUUID());
  }, []);

  useEffect(() => {
    const tick = () => setAcum(Date.now());
    tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, []);

  // Capturile primelor firme se descarcă dinainte: la „Trimite” trebuie să fie deja aici.
  useEffect(() => {
    for (const rand of cheiePrimele ? cheiePrimele.split(",") : []) {
      const [id, la] = rand.split("|");
      if (id && la) pregatestePoza(id, la).catch(() => undefined);
    }
  }, [cheiePrimele]);

  // Fiecare citire nouă din bază: stările locale pe care le confirmă (sau prea vechi) se uită.
  useEffect(() => {
    if (!pagina) return;
    const momentul = Date.now();
    const trimiseAcum = new Set(pagina.trimise.map((t) => t.id));
    setLocale((vechi) => {
      const nou = new Map(vechi);
      for (const [id, l] of vechi) {
        if (l.tip === "trimitere" || l.tip === "anulare") continue;
        if ((l.tip === "trimisa") === trimiseAcum.has(id) || momentul - l.reper > EXPIRA_MS) nou.delete(id);
      }
      return nou.size === vechi.size ? vechi : nou;
    });
  }, [pagina]);

  // Înapoi din WhatsApp: lista se recitește, ca firmele trimise între timp de altcineva să dispară.
  useEffect(() => {
    let ultima = 0;
    const laRevenire = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < 5000) return;
      ultima = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", laRevenire);
    return () => document.removeEventListener("visibilitychange", laRevenire);
  }, [router]);

  // ---- acțiuni ----------------------------------------------------------------
  const alegeCont = (id: number) => {
    setCont(id);
    try {
      window.localStorage.setItem(CHEIE_CONT, String(id));
    } catch {
      /* fără stocare, alegerea ține până la reîncărcare */
    }
  };

  const inchideBara = useCallback((deLaButon: boolean) => {
    setBara(null);
    if (deLaButon) titluLista.current?.focus();
  }, []);

  /** „vezi tot”: firma e a filei ăsteia 5 minute; la închidere se eliberează. */
  const comutaRand = (f: FirmaDeTrimis, deschis: boolean) => {
    if (deschisa && cheie) void elibereazaWhatsapp({ firmaId: deschisa, cheie }).catch(() => undefined);
    setDeschisa(deschis ? f.id : null);
    if (!deschis || !cheie || !contAles) return;
    void (async () => {
      const r = await rezervaWhatsapp({ firmaId: f.id, cont: contAles.id, cheie }).catch(() => null);
      if (r && !r.ok) {
        setErori((m) => cu(m, f.id, r.message));
        anunta(r.message);
        router.refresh();
      }
    })();
  };

  const trimite = (f: FirmaDeTrimis) => {
    if (!contAles || !cheie || suspendat !== null || !f.telefon || inCurs.current.has(f.id)) return;
    inCurs.current.add(f.id);
    const pe = contAles;
    const link = linkWhatsApp(f.telefon, mesajFirma(f, sablon, pe.titular?.trim() ?? ""), deschide);

    void (async () => {
      // 1. Poza, cât fila noastră are focusul.
      const poza = f.captura_la ? await copiazaPoza(f.id, f.captura_la) : null;
      // 2. Fereastra, cât browserul încă o socotește urmarea clicului.
      const fereastra = window.open("", "_blank");
      if (fereastra) pregatesteFereastra(fereastra);

      // Rândul pleacă din listă: focusul trece pe următoarea firmă (sau pe „Trimise azi”).
      const i = deTrimis.findIndex((x) => x.id === f.id);
      const vecin = deTrimis[i + 1] ?? deTrimis[i - 1];
      ((vecin && butoane.current.get(vecin.id)) ?? comutatorTrimise.current)?.focus();
      setErori((m) => fara(m, f.id));
      if (deschisa === f.id) setDeschisa(null);
      setLocale((m) => cu(m, f.id, { tip: "trimitere", firma: f, cont: pe.id, la: null, reper: Date.now() }));

      // 3. Marcarea.
      const r = await trimiteWhatsapp({ firmaId: f.id, cont: pe.id, cheie }).catch(() => ({ ok: false as const, message: CONEXIUNE }));
      inCurs.current.delete(f.id);
      if (!r.ok) {
        if (fereastra && !fereastra.closed) fereastra.close();
        setLocale((m) => fara(m, f.id));
        setErori((m) => cu(m, f.id, r.message));
        setBara({ id: ++secventa.current, tip: "eroare", firmaId: f.id, firma: f.nume, titlu: `Netrimis: ${f.nume}`, detaliu: r.message });
        anunta(`Netrimis: ${f.nume}. ${r.message}`);
        router.refresh();
        return;
      }

      // 4. Conversația, cu mesajul completat.
      setLocale((m) => cu(m, f.id, { tip: "trimisa", firma: f, cont: pe.id, la: new Date().toISOString(), reper: Date.now() }));
      const deschisaFereastra = !!fereastra && !fereastra.closed;
      if (deschisaFereastra) fereastra.location.replace(link);
      const despre = poza ? "Poza e copiată: lipește-o în conversație (Ctrl+V)." : poza === false ? "Poza nu s-a copiat: pleacă doar textul." : "Firma n-are captură: pleacă doar textul.";
      setBara({
        id: ++secventa.current,
        tip: deschisaFereastra ? "trimis" : "blocat",
        firmaId: f.id,
        firma: f.nume,
        contNume: pe.nume,
        titlu: deschisaFereastra ? `${f.nume}: trimis pe ${pe.nume}` : `${f.nume}: marcată, dar browserul n-a deschis WhatsApp`,
        detaliu: despre,
        link,
      });
      anunta(`${f.nume}: trimis pe ${pe.nume}. ${despre}`);
      router.refresh();
    })();
  };

  const anuleaza = (firmaId: string) => {
    const t = trimise.find((x) => x.firma.id === firmaId);
    if (!t || t.cont === null || inCurs.current.has(firmaId)) return;
    inCurs.current.add(firmaId);
    const { firma, cont: pe, la } = t;
    const nume = firma.nume;
    setLocale((m) => cu(m, firmaId, { tip: "anulare", firma, cont: pe, la, reper: Date.now() }));
    setBara({ id: ++secventa.current, tip: "anulare", firmaId, firma: nume, titlu: "Se anulează…", detaliu: nume });
    void (async () => {
      const r = await anuleazaWhatsapp(firmaId).catch(() => ({ ok: false as const, message: CONEXIUNE }));
      inCurs.current.delete(firmaId);
      if (!r.ok) {
        setLocale((m) => fara(m, firmaId));
        setBara({ id: ++secventa.current, tip: "eroare", firmaId, firma: nume, titlu: `Neanulat: ${nume}`, detaliu: r.message });
        anunta(`Neanulat: ${nume}. ${r.message}`);
        router.refresh();
        return;
      }
      setLocale((m) => cu(m, firmaId, { tip: "intoarsa", firma, cont: pe, la: null, reper: Date.now() }));
      // Fila WhatsApp nu mai e a noastră și nu se poate închide de aici: o spune bara.
      setBara({ id: ++secventa.current, tip: "anulat", firmaId, firma: nume, titlu: `Anulat: ${nume} e din nou de trimis`, detaliu: "Nu trimite mesajul deschis în WhatsApp." });
      anunta(`Anulat: ${nume} e din nou de trimis. Nu trimite mesajul deschis în WhatsApp.`);
      router.refresh();
    })();
  };

  const laDeschis = useCallback(() => {
    // WhatsApp s-a deschis din bară: devine bara obișnuită, cu cele 10 secunde de „Anulează”.
    setBara((b) => (b && b.tip === "blocat" ? { ...b, id: ++secventa.current, tip: "trimis", titlu: `${b.firma}: trimis pe ${b.contNume ?? "cont"}` } : b));
  }, []);

  // ---- notele de sus ----------------------------------------------------------
  const catreSetari = (text: string, href: string) => (
    <Link href={href} className={btnClass({ variant: "outline", size: "sm", className: BTN_SUS })}>
      {text}
    </Link>
  );
  const nota = (key: string, tone: "rose" | "apricot", text: ReactNode, actiune?: ReactNode) => (
    <InlineNote key={key} tone={tone} className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 flex-1 basis-60">{text}</p>
      {actiune}
    </InlineNote>
  );
  const note: ReactNode[] = [];
  if (suspendat !== null) note.push(nota("suspendat", "rose", `WhatsApp-ul e suspendat${suspendat ? ` (${suspendat})` : ""}: nu se trimite nimic.`, catreSetari("Setări", `${SETARI}#canale`)));
  if (conturi === null) note.push(nota("conturi", "rose", `Conturile nu s-au citit: ${fraza(eroareConturi ?? "citirea a căzut")} Reîncarcă pagina.`));
  else if (!active.length) note.push(nota("faracont", "apricot", "Niciun cont activ: fără cont nu se poate trimite.", catreSetari("Activează un cont", SETARI_CONTURI)));
  if (contAles && !contAles.titular?.trim()) note.push(nota("titular", "apricot", `„${contAles.nume}” n-are titular: numele rămâne gol în mesaj.`, catreSetari("Completează", SETARI_CONTURI)));
  if (eroareSetari) note.push(nota("setari", "rose", `Setările nu s-au citit: ${fraza(eroareSetari)} Firmele fără mesajul lor se deschid fără text.`));
  else if (!sablon.trim() && (pagina?.fara_mesaj ?? 0) > 0) note.push(nota("sablon", "apricot", "Șablonul e gol: firmele fără mesajul lor se deschid fără text.", catreSetari("Scrie șablonul", SETARI)));

  const motivBlocare = suspendat !== null ? "WhatsApp-ul e suspendat din Setări." : !contAles ? "Alege întâi contul de pe care trimiți." : null;

  // ---- lista ------------------------------------------------------------------
  const detalii = pagina
    ? [
        pagina.fara_mesaj ? `${num(pagina.fara_mesaj)} fără mesaj propriu` : null,
        pagina.fara_captura ? `${num(pagina.fara_captura)} fără captură` : null,
        pagina.verificate_demult ? `${num(pagina.verificate_demult)} cu site-ul verificat acum peste 30 de zile` : null,
        deschiseDeAltii ? `${num(deschiseDeAltii)} deschise acum de altcineva` : null,
      ].filter(Boolean)
    : [];
  const tinute = pagina?.tinute ?? [];

  return (
    <div className={cn("space-y-4", bara && "pb-24 lg:pb-16")}>
      <PageHead
        title="WhatsApp"
        pill={pagina ? `${num(total)} de trimis` : undefined}
        actions={deTrimis.length ? <VcfButton firme={deTrimis.map((f) => ({ ...f, email: null }))} numeFisier={`whatsapp-${azi}.vcf`} className={BTN_SUS} /> : null}
      />

      {note}

      {active.length ? (
        <Card as="section" aria-labelledby="whatsapp-cont">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="whatsapp-cont" className="text-[16px] font-semibold tracking-[-0.01em]">
              Trimit de pe
            </h2>
            <Link href={SETARI_CONTURI} className="-my-2 inline-flex min-h-10 items-center rounded-sm text-[13.5px] text-muted-foreground hover:text-foreground sm:min-h-0">
              Conturi →
            </Link>
          </div>
          <div role="radiogroup" aria-labelledby="whatsapp-cont" className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((c) => {
              const ales = contAles?.id === c.id;
              return (
                <label
                  key={c.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-[14px] border px-3.5 py-2.5 transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-lav",
                    ales ? "border-lav/40 bg-lav/[0.09]" : "border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06]"
                  )}
                >
                  <input type="radio" name="cont-whatsapp" value={c.id} checked={ales} onChange={() => alegeCont(c.id)} className="h-4 w-4 shrink-0 accent-(--color-lav)" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium leading-5">{c.nume}</span>
                    <span className="pu-num block truncate text-[13.5px] leading-5 text-muted-foreground">
                      {c.telefon}
                      {c.titular ? ` · ${c.titular}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[13px] leading-4 text-muted-foreground">
                    <span className="pu-num block text-[17px] font-semibold leading-5 text-foreground">{num(contor(c.id))}</span>
                    trimise azi
                  </span>
                </label>
              );
            })}
          </div>
          {!contAles ? <p className="mt-2 text-[13.5px] text-apricot-ink">Alege contul ca să poți trimite. Rămâne ținut minte pe dispozitivul ăsta.</p> : null}
        </Card>
      ) : null}

      <Card as="section" padded={false} aria-labelledby="whatsapp-de-trimis" className="overflow-hidden">
        <div className="border-b border-white/[0.06] px-3 py-3 sm:px-4">
          <h2 id="whatsapp-de-trimis" ref={titluLista} tabIndex={-1} className="text-[16px] font-semibold tracking-[-0.01em]">
            De trimis
            {pagina ? <span className="pu-num font-normal text-muted-foreground"> · {num(total)}</span> : null}
          </h2>
          {detalii.length ? <p className="mt-0.5 text-[13.5px] leading-5 text-muted-foreground">{detalii.join(" · ")}</p> : null}
        </div>
        {!pagina ? (
          <EroareCitire title="Lista de trimis nu s-a citit" message={eroarePagina ?? "Citirea a căzut."} className="py-10" />
        ) : deTrimis.length === 0 ? (
          <EmptyState
            icon={Send}
            title={deschiseDeAltii ? "Restul firmelor sunt deschise de altcineva" : "Nicio firmă gata de trimis"}
            text={deschiseDeAltii ? "Revin aici în cel mult 5 minute, dacă nu se trimit." : "Firmele apar aici singure când au site gata, linkul verificat și mobil."}
            className="py-10"
          />
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {deTrimis.map((f) => {
              const vechime = f.site_verificat_la && acum !== null ? Math.floor((acum - Date.parse(f.site_verificat_la)) / ZI_MS) : null;
              return (
                <WhatsAppRand
                  key={f.id}
                  firma={f}
                  mesaj={mesajFirma(f, sablon, contAles ? (contAles.titular?.trim() ?? "") : "{nume_titular}")}
                  verificatDeZile={vechime !== null && vechime >= 30 ? vechime : null}
                  deschis={deschisa === f.id}
                  eroare={erori.get(f.id) ?? null}
                  motivBlocare={motivBlocare}
                  butonRef={(el) => {
                    if (el) butoane.current.set(f.id, el);
                    else butoane.current.delete(f.id);
                  }}
                  onDeschide={(d) => comutaRand(f, d)}
                  onPregateste={() => {
                    if (f.captura_la) pregatestePoza(f.id, f.captura_la).catch(() => undefined);
                  }}
                  onTrimite={() => trimite(f)}
                  onCopiat={anunta}
                />
              );
            })}
          </ul>
        )}
        {pagina && pagina.total > pagina.firme.length ? (
          <div className="border-t border-white/[0.06] p-3 text-center">
            <Link href={`/admin/prospectare/whatsapp?cate=${cate + pas}`} scroll={false} className={btnClass({ variant: "outline", size: "sm", className: BTN_SUS })}>
              Arată încă {num(Math.min(pas, pagina.total - pagina.firme.length))}
            </Link>
          </div>
        ) : null}
      </Card>

      {tinute.length || pagina?.pe_alt_canal ? (
        <Card as="section" aria-labelledby="whatsapp-oprite">
          <h2 id="whatsapp-oprite" className="text-[16px] font-semibold tracking-[-0.01em]">
            Oprite, nu apar în listă
          </h2>
          <ul className="mt-2 space-y-1 text-[14px] leading-5 text-muted-foreground">
            {tinute.map((t) => (
              <li key={t.cod}>
                <span className="pu-num font-medium text-foreground">{firme(t.n)}</span>: {t.motiv}
              </li>
            ))}
            {pagina?.pe_alt_canal ? (
              <li>
                <span className="pu-num font-medium text-foreground">{firme(pagina.pe_alt_canal)}</span>: programate pe email
              </li>
            ) : null}
          </ul>
        </Card>
      ) : null}

      {trimise.length ? (
        <Card as="section" padded={false} aria-labelledby="whatsapp-trimise-titlu" className="overflow-hidden">
          <h2 id="whatsapp-trimise-titlu">
            <button
              ref={comutatorTrimise}
              type="button"
              aria-expanded={trimiseDeschis}
              aria-controls="whatsapp-trimise"
              onClick={() => setTrimiseDeschis((v) => !v)}
              className="flex min-h-12 w-full items-center gap-2 rounded-[22px] px-3 py-2.5 text-left hover:bg-white/[0.03] sm:px-4"
            >
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", trimiseDeschis && "rotate-180")} aria-hidden="true" />
              <span className="text-[16px] font-semibold tracking-[-0.01em]">Trimise azi</span>
              <span className="pu-num text-[14.5px] text-muted-foreground">· {num(Math.max(trimiseTotal, trimise.length))}</span>
              <span className="ml-auto text-[13.5px] text-muted-foreground" aria-hidden="true">
                {trimiseDeschis ? "Ascunde" : "Arată"}
              </span>
            </button>
          </h2>
          <div id="whatsapp-trimise" hidden={!trimiseDeschis}>
            <p className="border-t border-white/[0.06] px-3 py-2 text-[13.5px] leading-snug text-muted-foreground sm:px-4">
              „Anulează” merge 2 minute de la trimitere.{trimiseTotal > trimise.length ? ` Se văd ultimele ${num(trimise.length)}.` : ""}
            </p>
            <ul className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
              {trimise.map((t) => (
                <WhatsAppTrimisaRand
                  key={t.firma.id}
                  firma={t.firma}
                  contNume={numeCont(t.cont)}
                  la={t.la}
                  lucru={t.lucru}
                  deschide={deschide}
                  poateAnula={acum !== null && t.la !== null && acum - Date.parse(t.la) < ANULARE_MS}
                  onAnuleaza={() => anuleaza(t.firma.id)}
                />
              ))}
            </ul>
          </div>
        </Card>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {anunt}
      </p>

      <BaraTrimitere bara={bara} onAnuleaza={anuleaza} onDeschis={laDeschis} onInchide={inchideBara} />
    </div>
  );
}
