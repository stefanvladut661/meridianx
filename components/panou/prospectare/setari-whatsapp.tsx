"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save } from "lucide-react";
import { salveazaSablonNume, salveazaSetariWhatsapp } from "@/app/(admin)/admin/prospectare/actions";
import { dateTimeRo } from "@/components/panou/ui/format";
import { Btn, Card, SectionTitle } from "@/components/panou/ui/primitives";
import { inputClass } from "@/components/panou/ui/states";
import { useToast } from "@/components/panou/ui/toast";
import type { SablonMesaj, Setari } from "@/lib/prospectare/types";
import { cn } from "@/lib/utils";
import { EroareCitire } from "./prezentare-eroare";

/** Setările paginii WhatsApp (unde se deschide, ordinea listei) și șabloanele cu nume, modelul mesajelor scrise de roboți. */

type Alegere<T extends string> = { value: T; label: string; ajutor: string };

const DESCHIDE: Alegere<Setari["whatsapp_deschide"]>[] = [
  { value: "laptop", label: "Laptop", ajutor: "WhatsApp Web, direct în browser" },
  { value: "telefon", label: "Telefon", ajutor: "aplicația WhatsApp" },
];
const ORDINE: Alegere<Setari["whatsapp_ordine"]>[] = [
  { value: "vechi", label: "Cele mai vechi întâi", ajutor: "după data site-ului gata" },
  { value: "noi", label: "Cele mai noi întâi", ajutor: "după data site-ului gata" },
];

function Grup<T extends string>({ titlu, optiuni, value, disabled, onChange }: { titlu: string; optiuni: Alegere<T>[]; value: T; disabled: boolean; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-[13px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{titlu}</legend>
      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
        {optiuni.map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lav",
              value === o.value ? "border-lav/40 bg-lav/[0.08]" : "border-white/[0.09] hover:border-white/20"
            )}
          >
            <input type="radio" name={id} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1 h-4 w-4 shrink-0 accent-lav" />
            <span className="min-w-0">
              <span className="block text-[14.5px] font-medium">{o.label}</span>
              <span className="block text-[13px] text-muted-foreground">{o.ajutor}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Alegerile se salvează pe loc, fără buton. */
export function SetariWhatsapp({ deschide, ordine }: { deschide: Setari["whatsapp_deschide"]; ordine: Setari["whatsapp_ordine"] }) {
  const router = useRouter();
  const { notify } = useToast();
  const [valori, setValori] = useState({ deschide, ordine });
  const [pending, startTransition] = useTransition();

  const alege = (patch: Partial<typeof valori>) => {
    const inainte = valori;
    const nou = { ...valori, ...patch };
    setValori(nou);
    startTransition(async () => {
      const r = await salveazaSetariWhatsapp(nou).catch(() => ({ ok: false as const, message: "Conexiunea a căzut: setarea nu s-a salvat." }));
      notify(r.message, r.ok ? undefined : "error");
      if (!r.ok) setValori(inainte);
      router.refresh();
    });
  };

  return (
    <Card>
      <SectionTitle title="Pagina WhatsApp" />
      <div className="mt-3 grid gap-4 lg:grid-cols-2" aria-busy={pending || undefined}>
        <Grup titlu="„Trimite” deschide" optiuni={DESCHIDE} value={valori.deschide} disabled={pending} onChange={(v) => alege({ deschide: v })} />
        <Grup titlu="Ordinea listei" optiuni={ORDINE} value={valori.ordine} disabled={pending} onChange={(v) => alege({ ordine: v })} />
      </div>
    </Card>
  );
}

function FormularSablon({ sablon, onGata }: { sablon: SablonMesaj | null; onGata?: () => void }) {
  const id = useId();
  const router = useRouter();
  const { notify } = useToast();
  const [nume, setNume] = useState(sablon?.nume ?? "");
  const [text, setText] = useState(sablon?.text ?? "");
  const [eroare, setEroare] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const schimbat = nume.trim() !== (sablon?.nume ?? "").trim() || text.trim() !== (sablon?.text ?? "").trim();

  const salveaza = (e: FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const r = await salveazaSablonNume({ id: sablon?.id ?? null, nume, text }).catch(() => ({ ok: false as const, message: "Conexiunea a căzut: nu știm dacă s-a salvat. Reîncarcă pagina." }));
      setEroare(r.ok ? null : r.message);
      if (!r.ok) return;
      notify(r.message);
      router.refresh();
      onGata?.();
    });
  };

  return (
    <form onSubmit={salveaza} aria-busy={pending || undefined} className="space-y-2">
      <label htmlFor={`${id}-nume`} className="block text-[13px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
        Nume
      </label>
      <input id={`${id}-nume`} value={nume} onChange={(e) => setNume(e.target.value)} maxLength={100} autoComplete="off" className={inputClass("sm:max-w-sm")} />
      <label htmlFor={`${id}-text`} className="block pt-1 text-[13px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
        Text
      </label>
      <textarea
        id={`${id}-text`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={sablon ? 12 : 6}
        maxLength={2000}
        aria-invalid={eroare ? true : undefined}
        aria-describedby={eroare ? `${id}-e` : undefined}
        className={inputClass("h-auto resize-y py-2 leading-relaxed")}
      />
      {eroare ? (
        <p id={`${id}-e`} role="alert" className="text-[13.5px] text-rose">
          {eroare}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {sablon ? (
          <p className="mr-auto text-[13px] text-muted-foreground">
            {sablon.actualizat_de ? `${sablon.actualizat_de}, ` : ""}
            {dateTimeRo(sablon.actualizat_la)}
          </p>
        ) : (
          <Btn size="sm" variant="ghost" onClick={onGata}>
            Renunță
          </Btn>
        )}
        <Btn type="submit" size="sm" variant="primary" icon={pending ? Loader2 : Save} disabled={!schimbat || !nume.trim() || !text.trim() || pending}>
          {sablon ? "Salvează" : "Adaugă șablonul"}
          {sablon ? <span className="sr-only"> șablonul {sablon.nume}</span> : null}
        </Btn>
      </div>
    </form>
  );
}

export function SetariSabloaneNume({ sabloane, eroare }: { sabloane: SablonMesaj[] | null; eroare: string | null }) {
  const [nou, setNou] = useState(false);
  return (
    <Card id="sabloane" className="scroll-mt-24">
      <SectionTitle
        title="Șabloane"
        info="Modelul după care roboții scriu mesajul fiecărei firme. O schimbare aici nu atinge mesajele deja scrise."
        action={
          sabloane && !nou ? (
            <Btn size="sm" variant="outline" icon={Plus} onClick={() => setNou(true)}>
              Adaugă șablon
            </Btn>
          ) : null
        }
      />
      {sabloane === null ? (
        <EroareCitire title="Șabloanele nu s-au citit" message={eroare ?? "Citirea a căzut."} className="py-8" />
      ) : (
        <ul className="mt-3 divide-y divide-white/[0.06]">
          {sabloane.map((s) => (
            <li key={`${s.id}-${s.actualizat_la}`} className="py-4 first:pt-0 last:pb-0">
              <FormularSablon sablon={s} />
            </li>
          ))}
          {nou ? (
            <li className="py-4 last:pb-0">
              <FormularSablon sablon={null} onGata={() => setNou(false)} />
            </li>
          ) : null}
        </ul>
      )}
    </Card>
  );
}
