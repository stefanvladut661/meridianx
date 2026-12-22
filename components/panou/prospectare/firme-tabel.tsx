"use client";

import { Fragment, useState, useTransition, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTimeRo, relativeRo } from "@/components/panou/ui/format";
import { ErrorState } from "@/components/panou/ui/states";
import { ETAPE } from "@/lib/prospectare/labels";
import { contactFirma, linkWhatsApp } from "@/lib/prospectare/contact";
import type { DeschideWhatsapp, FirmaRand } from "@/lib/prospectare/types";
import { CanaleBadge, StageBadge } from "./stage-badge";
import { linkWeb } from "./firme-format";
import { CasutaFirma, CasutaTot, useSelectie } from "./firme-selectie";

/**
 * Tabelul firmelor, ca în Excel (pe tema închisă a adminului): celule conturate, antet plin și fix
 * sus, rânduri alternante, derulare în tabel. Prima coloană e numărul de site; numărul de cercetare
 * stă mic, sub nume. Un clic pe rând (sau pe nume, de la tastatură) pune `?firma=<id>` în adresă,
 * iar pagina de server deschide fișa. Sub 1024 px, rândurile devin carduri.
 */

const etapaMeta = (f: FirmaRand) => ETAPE[f.etapa] ?? ETAPE.cercetat;

/** Conversația cu firma, fără mesaj: primul mesaj pleacă doar din pagina WhatsApp, unde se și marchează. */
function DeschideConversatia({ firma, mobil, deschide }: { firma: FirmaRand; mobil: string; deschide: DeschideWhatsapp }) {
  return (
    <a
      href={linkWhatsApp(mobil, "", deschide)}
      target="_blank"
      rel="noreferrer"
      title="Deschide conversația pe WhatsApp"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] text-mint hover:bg-white/[0.07] lg:h-7 lg:w-7"
    >
      <MessageCircle className="h-4 w-4 lg:h-3.5 lg:w-3.5" aria-hidden="true" />
      <span className="sr-only">
        WhatsApp cu {firma.nume}, {mobil} (filă nouă)
      </span>
    </a>
  );
}

const Lipsa = ({ children }: { children: string }) => <span className="whitespace-nowrap text-apricot-ink">{children}</span>;

/** Ținută deoparte din trimiterea pe WhatsApp: se vede pe rând, motivul în fișă. */
const Oprita = ({ firma }: { firma: FirmaRand }) =>
  firma.tinuta_cod && !firma.whatsapp_la ? (
    <span className="text-[12.5px] text-apricot-ink" title={firma.tinuta_motiv ?? undefined}>
      oprită{firma.tinuta_cod === "rito" ? ": Rito" : ""}
    </span>
  ) : null;

/** Grupele ordinii implicite (migrarea 37): eticheta rândului cu care începe fiecare grupă. */
const GRUPE: Record<number, string> = {
  1: "Cu site, necontactate",
  2: "Cu site, contactate sau închise",
  3: "Fără site publicat",
};

const TH = "sticky top-0 z-10 whitespace-nowrap border-b border-r border-white/[0.12] bg-head-3 px-2.5 py-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-foreground/90";
const TD = "border-b border-r border-white/[0.08] px-2.5 py-2 align-middle";

export function FirmeTabel({ firme, acum, selectatId, grupe = false, deschide: undeSeDeschide }: { firme: FirmaRand[]; acum: number; selectatId: string | null; grupe?: boolean; deschide: DeschideWhatsapp }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [deschid, setDeschid] = useState<string | null>(null);
  const selectie = useSelectie();
  const selectez = Boolean(selectie?.activ);
  const coloane = selectez ? 11 : 10;

  const hrefFirma = (id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("firma", id);
    return `${pathname}?${next.toString()}`;
  };

  const deschide = (id: string) => {
    setDeschid(id);
    startTransition(() => router.push(hrefFirma(id), { scroll: false }));
  };

  // Ctrl/Cmd/Shift + clic sau clic de mijloc: lasă browserul să deschidă fișa în altă filă.
  const peLink = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    deschide(id);
  };

  // Clicul pe linkul demo își face treaba lui, nu deschide fișa. În modul „Selectează”, rândul se bifează.
  const peRand = (event: MouseEvent<HTMLTableRowElement>, id: string) => {
    if ((event.target as HTMLElement).closest("a, button, input")) return;
    if (selectez) selectie?.comuta(id);
    else deschide(id);
  };

  const seDeschide = (id: string) => pending && deschid === id;

  return (
    <>
      {/* Derularea e în tabel, cu antetul fix; regiunea se poate focaliza ca să se deruleze și de la tastatură.
          `relative`: textele pentru cititoarele de ecran (absolute) rămân în regiune și nu lărgesc pagina. */}
      <div className="relative hidden max-h-[calc(100dvh-13rem)] min-h-[240px] overflow-auto lg:block" tabIndex={0} role="region" aria-label="Tabelul firmelor">
        <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-left text-[13.5px]">
          <caption className="sr-only">Firmele din filtrele curente. Numele firmei deschide fișa cu detalii și cronologie.</caption>
          <thead>
            <tr>
              {selectez ? (
                <th scope="col" className={cn(TH, "w-[44px] border-l text-center")}>
                  <CasutaTot className="flex justify-center" />
                </th>
              ) : null}
              <th scope="col" className={cn(TH, "w-[76px] text-center", !selectez && "border-l")}>
                Nr site
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Nume
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Nișă
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Oraș
              </th>
              <th scope="col" className={cn(TH, "text-center")}>
                Etapă
              </th>
              <th scope="col" className={cn(TH, "text-center")}>
                Canale
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Telefon
              </th>
              <th scope="col" className={cn(TH, "text-left")}>
                Email
              </th>
              <th scope="col" className={cn(TH, "text-center")}>
                Site demo
              </th>
              <th scope="col" className={cn(TH, "text-center")}>
                Actualizată
              </th>
            </tr>
          </thead>
          <tbody>
            {firme.map((f, i) => {
              const demo = linkWeb(f.link_demo);
              const activ = selectatId === f.id;
              const contact = contactFirma(f);
              const grupaNoua = grupe && (i === 0 || firme[i - 1].grupa_tabel !== f.grupa_tabel) && Boolean(GRUPE[f.grupa_tabel]);
              return (
                <Fragment key={f.id}>
                  {grupaNoua ? (
                    <tr>
                      <th scope="colgroup" colSpan={coloane} className="border-b border-l border-r border-white/[0.12] bg-head-2 px-3 py-1.5 text-left text-[12.5px] font-semibold text-lav">
                        {GRUPE[f.grupa_tabel]}
                      </th>
                    </tr>
                  ) : null}
                  <tr
                    onClick={(event) => peRand(event, f.id)}
                    aria-busy={seDeschide(f.id) || undefined}
                    aria-selected={selectez ? selectie?.alese.has(f.id) : undefined}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-lav/[0.09]",
                      activ || (selectez && selectie?.alese.has(f.id)) ? "bg-lav/[0.13]" : i % 2 === 0 ? "bg-white/[0.012]" : "bg-white/[0.045]"
                    )}
                  >
                    {selectez ? (
                      <td className={cn(TD, "border-l text-center")}>
                        <CasutaFirma id={f.id} nume={f.nume} />
                      </td>
                    ) : null}
                    <td className={cn(TD, "text-center", !selectez && "border-l")}>
                      {f.nr_site === null ? (
                        <span className="text-muted-foreground" title="Site nepublicat">
                          —
                        </span>
                      ) : (
                        <span className="pu-num text-[14px] font-semibold">{f.nr_site}</span>
                      )}
                    </td>
                    <td className={cn(TD, "max-w-[240px]")}>
                      <Link
                        href={hrefFirma(f.id)}
                        prefetch={false}
                        scroll={false}
                        onClick={(event) => peLink(event, f.id)}
                        aria-current={activ ? "true" : undefined}
                        className="flex min-w-0 items-center gap-1.5 rounded-sm text-[14px] font-medium hover:text-lav"
                      >
                        <span className="truncate">{f.nume}</span>
                        {seDeschide(f.id) ? (
                          <>
                            <Loader2 className="h-3 w-3 shrink-0 text-muted-foreground motion-safe:animate-spin" aria-hidden="true" />
                            <span className="sr-only">Se deschide fișa</span>
                          </>
                        ) : null}
                      </Link>
                      <p className="truncate text-[13px] text-muted-foreground">
                        <span className="pu-num" title="Numărul de cercetare">
                          #{f.nr}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{f.domeniu}</span>
                        {f.alocat_lui ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono text-lav" title="Lista de construcție">
                              {f.alocat_lui}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </td>
                    <td className={cn(TD, "max-w-[150px] truncate")}>{f.nisa ?? <span className="text-muted-foreground">—</span>}</td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      {f.oras ?? <span className="text-muted-foreground">—</span>}
                      {f.judet ? <span className="text-muted-foreground"> · {f.judet}</span> : null}
                    </td>
                    <td className={cn(TD, "text-center")}>
                      <StageBadge etapa={f.etapa} />
                      <span className="block">
                        <Oprita firma={f} />
                      </span>
                    </td>
                    <td className={cn(TD, "text-center")}>
                      <CanaleBadge firma={f} className="justify-center" />
                    </td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      {/* Numărul e text, nu link de apel: se sună doar din „Apeluri azi”, unde firma intră pe telefon. */}
                      <span className="flex items-center gap-2">
                        {contact.mobil ? (
                          <>
                            <DeschideConversatia firma={f} mobil={contact.mobil} deschide={undeSeDeschide} />
                            <span className="pu-num">{contact.mobil}</span>
                          </>
                        ) : (
                          <Lipsa>fără mobil</Lipsa>
                        )}
                      </span>
                      {contact.fix ? <span className="pu-num block text-[13px] text-muted-foreground">fix {contact.fix}</span> : null}
                    </td>
                    <td className={cn(TD, "max-w-[190px] truncate text-muted-foreground")}>{contact.email ?? <Lipsa>fără email</Lipsa>}</td>
                    <td className={cn(TD, "text-center")}>
                      {demo ? (
                        <a href={demo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-sm text-lav hover:underline">
                          demo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span className="sr-only"> pentru {f.nume} (se deschide într-o filă nouă)</span>
                        </a>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-center text-muted-foreground")}>
                      <time dateTime={f.actualizat_la} title={dateTimeRo(f.actualizat_la)}>
                        {relativeRo(f.actualizat_la, acum)}
                      </time>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectez ? <CasutaTot cuText className="px-4 pt-3 lg:hidden" /> : null}
      <ul className="space-y-2 p-3 lg:hidden">
        {firme.map((f) => {
          const activ = selectatId === f.id;
          const loc = [f.nisa, f.oras].filter(Boolean).join(" · ");
          const contact = contactFirma(f);
          return (
            <li key={f.id} className="relative flex items-start gap-2.5">
              {selectez ? <CasutaFirma id={f.id} nume={f.nume} className="mt-4 h-5 w-5" /> : null}
              <Link
                href={hrefFirma(f.id)}
                prefetch={false}
                scroll={false}
                onClick={(event) => peLink(event, f.id)}
                aria-current={activ ? "true" : undefined}
                aria-busy={seDeschide(f.id) || undefined}
                className={cn("block w-full min-w-0 rounded-xl border border-l-2 border-border p-3 text-left transition-colors hover:bg-white/[0.04]", etapaMeta(f).bara, activ && "bg-white/[0.05]")}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-medium">{f.nume}</p>
                    {loc ? <p className="truncate text-[12.5px] text-muted-foreground">{loc}</p> : null}
                  </div>
                  <span className="flex shrink-0 flex-col items-end gap-0.5 text-[12.5px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      {seDeschide(f.id) ? (
                        <>
                          <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" />
                          <span className="sr-only">Se deschide fișa</span>
                        </>
                      ) : null}
                      {f.nr_site === null ? null : (
                        <span className="pu-num rounded-md border border-white/[0.12] bg-white/[0.06] px-1.5 text-[13px] font-semibold text-foreground">Site {f.nr_site}</span>
                      )}
                    </span>
                    <span className="pu-num" title="Numărul de cercetare">
                      #{f.nr}
                    </span>
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <StageBadge etapa={f.etapa} />
                  <CanaleBadge firma={f} />
                  <Oprita firma={f} />
                </div>
                <p className={cn("mt-1.5 flex min-w-0 flex-wrap gap-x-2 text-[13px] text-muted-foreground", contact.mobil && "min-h-9 items-center pr-11")}>
                  {contact.mobil ? <span className="pu-num text-foreground/85">{contact.mobil}</span> : <Lipsa>fără mobil</Lipsa>}
                  {contact.fix ? <span className="pu-num">· fix {contact.fix}</span> : null}
                  <span aria-hidden="true">·</span>
                  {contact.email ? <span className="min-w-0 truncate">{contact.email}</span> : <Lipsa>fără email</Lipsa>}
                </p>
              </Link>
              {/* Lângă link, nu în el: două linkuri nu se pun unul în altul. */}
              {contact.mobil ? (
                <span className="absolute bottom-3 right-3">
                  <DeschideConversatia firma={f} mobil={contact.mobil} deschide={undeSeDeschide} />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Tabelul n-a venit din bază: mesajul exact și „Încearcă din nou”, care recitește pagina. */
export function FirmeEroare({ mesaj }: { mesaj: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <ErrorState
      title="Tabelul nu s-a încărcat"
      text={mesaj}
      onRetry={() => startTransition(() => router.refresh())}
      retryLabel={pending ? "Se reîncearcă…" : "Încearcă din nou"}
    />
  );
}
