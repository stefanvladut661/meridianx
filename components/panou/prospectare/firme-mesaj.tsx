"use client";

import { useId, useState, useTransition } from "react";
import { Loader2, MessageCircle, Save } from "lucide-react";
import { salveazaMesaj } from "@/app/(admin)/admin/prospectare/actions";
import { dateTimeRo } from "@/components/panou/ui/format";
import { Btn } from "@/components/panou/ui/primitives";
import { inputClass } from "@/components/panou/ui/states";
import { umpleSablon } from "@/lib/prospectare/contact";
import type { Firma } from "@/lib/prospectare/types";
import { cn } from "@/lib/utils";

/**
 * Mesajul WhatsApp al firmei, în fișă: cel scris de robot (sau de om), de corectat înainte de trimitere. Linkul demo
 * se vede întreg; `{nume_titular}` rămâne variabilă, îl pune contul ales la „Trimite”. Fără mesaj, pleacă șablonul.
 */

const MAX = 2000;
const TITULAR = "{nume_titular}";

const cuLink = (firma: Firma): string => (firma.mesaj_whatsapp ?? "").replaceAll("{link_demo}", firma.link_demo ?? "{link_demo}");

export function MesajFirma({ firma, sablon }: { firma: Firma; sablon: string }) {
  const id = useId();
  const salvat = cuLink(firma);
  const [text, setText] = useState(salvat);
  const [baza, setBaza] = useState(salvat);
  const [scriu, setScriu] = useState(false);
  const [raspuns, setRaspuns] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // Mesajul s-a schimbat în bază (după salvare sau de la robot): editorul pornește de la el.
  if (salvat !== baza) {
    setBaza(salvat);
    setText(salvat);
  }

  const alFirmei = Boolean(firma.mesaj_whatsapp);
  const trimis = Boolean(firma.whatsapp_la);
  const dinSablon = sablon.trim() ? umpleSablon(sablon, firma, "", TITULAR) : "";
  const modificat = text.trim() !== salvat.trim();

  const salveaza = (valoare: string) =>
    startTransition(async () => {
      const r = await salveazaMesaj({ firmaId: firma.id, mesaj: valoare }).catch(() => ({ ok: false as const, message: "Conexiunea a căzut: nu știm dacă s-a salvat. Reîncarcă fișa." }));
      setRaspuns({ ok: r.ok, text: r.message });
      // Acțiunea reîmprospătează singură pagina: fără încă o citire aici.
      if (r.ok) setScriu(false);
    });

  const sursa = [
    alFirmei && firma.mesaj_editat ? `corectat de ${firma.mesaj_de ?? "un admin"}` : null,
    alFirmei && !firma.mesaj_editat ? `scris de ${firma.mesaj_de ?? "robot"}` : null,
    alFirmei && firma.mesaj_la ? dateTimeRo(firma.mesaj_la) : null,
    firma.sablon_folosit ? `după „${firma.sablon_folosit}”` : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby={`${id}-titlu`} className="space-y-2 rounded-xl border border-border bg-white/[0.03] px-3.5 py-3 text-[13.5px] leading-relaxed">
      <h3 id={`${id}-titlu`} className="flex items-center gap-1.5 text-[12px] uppercase tracking-[0.12em] text-muted-foreground">
        <MessageCircle className="h-3 w-3" aria-hidden="true" />
        Mesajul WhatsApp
      </h3>
      {sursa.length ? <p className="text-[13px] text-muted-foreground">{sursa.join(" · ")}</p> : null}

      {trimis ? (
        <p className="whitespace-pre-wrap break-words text-[14px] text-foreground/80">{salvat || "A plecat șablonul din Setări."}</p>
      ) : alFirmei || scriu ? (
        <>
          <label htmlFor={`${id}-text`} className="sr-only">
            Mesajul pentru {firma.nume}
          </label>
          <textarea
            id={`${id}-text`}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setRaspuns(null);
            }}
            rows={10}
            maxLength={MAX}
            readOnly={pending}
            aria-describedby={`${id}-ajutor`}
            className={inputClass("h-auto resize-y py-2 text-[14px] leading-relaxed read-only:opacity-60")}
          />
          <p id={`${id}-ajutor`} className="flex justify-between gap-3 text-[13px] text-muted-foreground">
            <span>
              <code className="font-mono">{TITULAR}</code> devine numele de pe contul ales. Păstrează-l, și linkul demo.
            </span>
            <span className="pu-num shrink-0">
              {text.length}/{MAX}
            </span>
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {alFirmei ? (
              <Btn size="sm" variant="ghost" disabled={pending} onClick={() => salveaza("")}>
                Folosește șablonul
              </Btn>
            ) : (
              <Btn
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setText(salvat);
                  setRaspuns(null);
                  setScriu(false);
                }}
              >
                Renunță
              </Btn>
            )}
            <Btn size="sm" variant="primary" icon={pending ? Loader2 : Save} disabled={!modificat || !text.trim() || pending} onClick={() => salveaza(text)}>
              Salvează mesajul
            </Btn>
          </div>
        </>
      ) : (
        <>
          <p className="text-apricot-ink-2">Fără mesaj scris pentru ea: pleacă șablonul din Setări.</p>
          <p className="whitespace-pre-wrap break-words text-[14px] text-foreground/75">{dinSablon || "Șablonul e gol."}</p>
          <Btn
            size="sm"
            variant="outline"
            onClick={() => {
              setText(dinSablon);
              setScriu(true);
            }}
          >
            Scrie un mesaj pentru ea
          </Btn>
        </>
      )}
      <p aria-live="polite" className={cn("text-[13px]", raspuns && !raspuns.ok ? "text-rose" : "text-muted-foreground", !raspuns && !pending && "sr-only")}>
        {pending ? "Se salvează…" : (raspuns?.text ?? "")}
      </p>
    </section>
  );
}
