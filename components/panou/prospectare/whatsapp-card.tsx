"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, MessageCircle } from "lucide-react";
import { timeRo } from "@/components/panou/ui/format";
import { btnClass } from "@/components/panou/ui/primitives";
import { linkWhatsApp, numarAfisat, numarScurt } from "@/lib/prospectare/contact";
import type { DeschideWhatsapp, FirmaDeTrimis, FirmaRand } from "@/lib/prospectare/types";
import { cn } from "@/lib/utils";
import { urlCaptura } from "./whatsapp-poza";

/** Rândurile din pagina WhatsApp: o firmă de trimis și una trimisă azi. */

/** Numărul unui cont, ca în Setări: „+40 771 464 310” (un număr care nu e mobil românesc rămâne cum e scris). */
export function telefonCont(telefon: string): string {
  const scurt = numarScurt(telefon);
  return /^7\d{8}$/.test(scurt) ? `+40 ${scurt.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3")}` : telefon.trim();
}

/** „41 de zile”, „31 de zile”, „105 zile”. */
const zile = (n: number): string => (n % 100 >= 20 || n % 100 === 0 ? `${n} de zile` : `${n} zile`);

/** Fișa firmei: tabelul Firme o deschide din `?firma=<id>`. */
const linkFisa = (id: string): string => `/admin/prospectare/firme?firma=${encodeURIComponent(id)}`;

/**
 * Fereastra deschisă chiar în clic, cât așteptăm baza: un text, nu o pagină
 * albă. Legătura cu pagina noastră se taie (`opener`), dar referința rămâne
 * la noi: o trimitem la WhatsApp după marcare sau o închidem la refuz.
 */
export function pregatesteFereastra(fereastra: Window): void {
  try {
    fereastra.opener = null;
    fereastra.document.title = "Se deschide WhatsApp…";
    fereastra.document.body.style.cssText = "margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;background:#0C0C10;color:#EDEDF0";
    fereastra.document.body.textContent = "Se deschide WhatsApp…";
  } catch {
    /* unele browsere nu lasă scrierea în fereastra nouă; nu contează */
  }
}

/** Copiere secundară, mică: eticheta vizibilă e prima parte din numele accesibil. */
function CopiazaMic({
  valoare,
  eticheta,
  descriere,
  anunt,
  onCopiat,
}: {
  valoare: string;
  eticheta: string;
  descriere: string;
  /** Ce aude cititorul de ecran după copiere. */
  anunt: string;
  onCopiat: (text: string) => void;
}) {
  const [copiat, setCopiat] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const copiaza = async () => {
    try {
      await navigator.clipboard.writeText(valoare);
      onCopiat(anunt);
    } catch {
      onCopiat("Browserul n-a lăsat copierea: ține apăsat pe text și copiază-l manual.");
      return;
    }
    setCopiat(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiat(false), 2000);
  };

  const Icon = copiat ? Check : Copy;
  return (
    <button
      type="button"
      onClick={copiaza}
      title={descriere}
      className={btnClass({
        variant: "outline",
        size: "xs",
        className: cn("h-8 gap-1 border-white/[0.09] px-2 text-[13px] font-normal text-muted-foreground hover:text-foreground", copiat && "text-mint"),
      })}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {copiat ? "Copiat" : eticheta}
      <span className="sr-only">: {descriere}</span>
    </button>
  );
}

/** Captura, mică, în rând: un clic o deschide mare, în filă nouă. Fără captură: locul ei, cu text. */
function Miniatura({ firma }: { firma: FirmaDeTrimis }) {
  const [cazuta, setCazuta] = useState(false);
  const cadru = "h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-white/[0.09] bg-white/[0.03]";
  if (!firma.captura_la || cazuta) {
    return <span className={cn(cadru, "flex items-center justify-center px-1 text-center text-[12.5px] leading-tight text-muted-foreground")}>{cazuta ? "captura nu s-a citit" : "fără captură"}</span>;
  }
  const url = urlCaptura(firma.id, firma.captura_la);
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Deschide captura" className={cn(cadru, "block hover:border-lav/40")}>
      {/* Rută privată, cu sesiune: optimizatorul de imagini n-o poate citi. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={`Captura demo-ului ${firma.nume}`} loading="lazy" decoding="async" onError={() => setCazuta(true)} className="h-full w-full object-cover object-top" />
    </a>
  );
}

/**
 * O firmă gata de trimis: captura, numele, mobilul, orașul, nișa, demo-ul, mesajul (o linie, cu „vezi tot”) și
 * „Trimite”. „vezi tot” o rezervă câteva minute, ca să n-o trimită altcineva cât citești.
 */
export function WhatsAppRand({
  firma,
  mesaj,
  verificatDeZile,
  deschis,
  eroare,
  motivBlocare,
  butonRef,
  onDeschide,
  onPregateste,
  onTrimite,
  onCopiat,
}: {
  firma: FirmaDeTrimis;
  /** Mesajul care pleacă, cu titularul contului ales; gol când nu există nici mesaj, nici șablon. */
  mesaj: string;
  /** Site-ul vechi verificat acum prea multe zile (peste 30); null = recent sau necunoscut. */
  verificatDeZile: number | null;
  deschis: boolean;
  eroare: string | null;
  /** De ce nu se poate trimite; null: se poate. */
  motivBlocare: string | null;
  butonRef: Ref<HTMLButtonElement>;
  onDeschide: (deschis: boolean) => void;
  /** Mouse-ul sau focusul a ajuns pe „Trimite”: se pregătește captura. */
  onPregateste: () => void;
  onTrimite: () => void;
  onCopiat: (text: string) => void;
}) {
  const idMesaj = useId();
  const idMotiv = useId();

  return (
    <li className="px-3 py-3 sm:px-4">
      <div className="flex items-start gap-3">
        <Miniatura firma={firma} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Link href={linkFisa(firma.id)} className="inline-block max-w-full truncate align-top text-[15px] font-medium leading-5 underline-offset-2 hover:underline">
                {firma.nume}
              </Link>
              <p className="text-[13.5px] leading-5 text-muted-foreground">
                <span className="pu-num text-foreground/85">{firma.telefon ? numarAfisat(firma.telefon) : ""}</span>
                {firma.oras ? ` · ${firma.oras}` : ""}
                {firma.nisa ? ` · ${firma.nisa}` : ""}
              </p>
            </div>
            <button
              ref={butonRef}
              type="button"
              onClick={onTrimite}
              onPointerEnter={onPregateste}
              onFocus={onPregateste}
              disabled={motivBlocare !== null}
              aria-describedby={motivBlocare ? idMotiv : undefined}
              className={btnClass({ variant: "primary", size: "sm", className: "h-10 shrink-0 px-3.5 text-[14.5px] sm:h-9" })}
            >
              <MessageCircle className="hidden h-4 w-4 sm:block" aria-hidden="true" />
              Trimite
              <span className="sr-only"> către {firma.nume}</span>
            </button>
          </div>
          <p className="flex flex-wrap items-center gap-x-2.5 text-[13.5px] leading-5">
            {firma.link_demo ? (
              <a href={firma.link_demo} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 text-lav/90 underline-offset-2 hover:text-lav hover:underline sm:min-h-0">
                Demo
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span className="sr-only"> pentru {firma.nume} (filă nouă)</span>
              </a>
            ) : null}
            {firma.mesaj_whatsapp ? null : <span className="text-apricot-ink">fără mesaj propriu: pleacă șablonul</span>}
            {verificatDeZile !== null ? <span className="text-apricot-ink">site verificat acum {zile(verificatDeZile)}</span> : null}
          </p>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {mesaj ? (
          <>
            <p
              id={idMesaj}
              className={cn(
                "text-[14px] leading-5 text-foreground/75",
                deschis ? "basis-full whitespace-pre-wrap break-words rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-2" : "min-w-0 flex-1 truncate"
              )}
            >
              {mesaj}
            </p>
            <button
              type="button"
              aria-expanded={deschis}
              aria-controls={idMesaj}
              onClick={() => onDeschide(!deschis)}
              className="h-8 shrink-0 rounded-md px-1.5 text-[13.5px] text-lav/90 underline-offset-2 hover:text-lav hover:underline"
            >
              {deschis ? "ascunde" : "vezi tot"}
              <span className="sr-only"> mesajul pentru {firma.nume}</span>
            </button>
          </>
        ) : (
          <p className="min-w-0 flex-1 text-[14px] leading-5 text-muted-foreground">Fără mesaj și fără șablon: WhatsApp se deschide gol.</p>
        )}
        <span className="ml-auto flex shrink-0 gap-1">
          {firma.telefon ? <CopiazaMic valoare={numarScurt(firma.telefon)} eticheta="Nr." descriere={`copiază numărul ${numarAfisat(firma.telefon)}, fără 0`} anunt="Numărul copiat, fără 0 în față." onCopiat={onCopiat} /> : null}
          {mesaj ? <CopiazaMic valoare={mesaj} eticheta="Mesaj" descriere={`copiază mesajul pentru ${firma.nume}`} anunt="Mesajul copiat." onCopiat={onCopiat} /> : null}
        </span>
      </div>

      {motivBlocare ? (
        <p id={idMotiv} className="sr-only">
          {motivBlocare}
        </p>
      ) : null}
      {eroare ? <p className="mt-1.5 rounded-lg border border-rose/25 bg-rose/[0.07] px-2.5 py-1.5 text-[13.5px] leading-snug text-rose-ink-2">{eroare}</p> : null}
    </li>
  );
}

/**
 * O firmă din „Trimise azi”: ora, contul, numărul; „Anulează” cât mai merge
 * (2 minute de la trimitere) și conversația, redeschisă fără mesajul pregătit,
 * ca să nu-l trimiți de două ori.
 */
export function WhatsAppTrimisaRand({
  firma,
  contNume,
  la,
  lucru,
  deschide,
  poateAnula,
  onAnuleaza,
}: {
  firma: Pick<FirmaRand, "id" | "nume" | "telefon">;
  contNume: string;
  la: string | null;
  /** „trimitere”: se marchează chiar acum; „anulare”: se întoarce în listă. */
  lucru: "trimitere" | "anulare" | null;
  deschide: DeschideWhatsapp;
  poateAnula: boolean;
  onAnuleaza: () => void;
}) {
  return (
    <li className="flex items-center gap-2 px-3 py-2 sm:px-4" aria-busy={lucru !== null || undefined}>
      <div className="min-w-0 flex-1">
        <Link href={linkFisa(firma.id)} className="inline-block max-w-full truncate align-top text-[15px] font-medium leading-5 underline-offset-2 hover:underline">
          {firma.nume}
        </Link>
        <p className="truncate text-[13.5px] leading-4 text-muted-foreground">
          <span className={cn("pu-num", lucru ? "text-lav" : "text-foreground/85")}>{lucru === "anulare" ? "Se anulează…" : lucru ? "Se marchează…" : la ? timeRo(la) : "azi"}</span>
          {` · ${contNume}`}
          {firma.telefon ? <span className="pu-num"> · {numarAfisat(firma.telefon)}</span> : null}
        </p>
      </div>
      {poateAnula && !lucru ? (
        <button type="button" onClick={onAnuleaza} className={btnClass({ variant: "outline", size: "xs", className: "h-9 px-2.5 text-[13.5px] sm:h-8" })}>
          Anulează
          <span className="sr-only"> marcarea pentru {firma.nume}</span>
        </button>
      ) : null}
      {firma.telefon ? (
        <a
          href={linkWhatsApp(firma.telefon, "", deschide)}
          target="_blank"
          rel="noreferrer"
          title="Deschide conversația, fără mesaj"
          className={btnClass({ variant: "ghost", size: "xs", className: "h-9 w-9 shrink-0 px-0 sm:h-8 sm:w-8" })}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Deschide conversația cu {firma.nume}, fără mesaj (filă nouă)</span>
        </a>
      ) : null}
    </li>
  );
}
