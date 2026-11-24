"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { TEMA_COOKIE, parseTema, type PanouTema } from "@/lib/panou/tema";

/**
 * Comutatorul de temă al panoului (închisă ↔ deschisă).
 *
 * Starea adevărată e atributul `data-panou-tema` de pe <html>, pus de layout
 * din cookie. Aici doar îl citim și îl schimbăm: cookie-ul (pentru server, la
 * următoarea încărcare) și atributul (pentru acum). Altă filă deschisă află
 * prin `storage` și se schimbă și ea.
 */

const ANUNT = "panou-tema-anunt";
const listeners = new Set<() => void>();

function citeste(): PanouTema {
  return parseTema(document.documentElement.dataset.panouTema);
}

function aplica(tema: PanouTema) {
  const root = document.documentElement;
  // Un cadru fără tranziții: culorile sar toate deodată, nu se târăsc pe rând.
  root.classList.add("pu-tema-schimb");
  root.dataset.panouTema = tema;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("pu-tema-schimb")));
  listeners.forEach((listener) => listener());
}

export function setPanouTema(tema: PanouTema) {
  // Un an; Lax ajunge (cookie de afișare, nu de sesiune).
  document.cookie = `${TEMA_COOKIE}=${tema}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  aplica(tema);
  try {
    localStorage.setItem(ANUNT, `${tema}:${Date.now()}`);
  } catch {
    // fără localStorage (mod privat strict): celelalte file se schimbă la reîncărcare
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ANUNT && event.newValue) aplica(parseTema(event.newValue.split(":")[0]));
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePanouTema(): [PanouTema, () => void] {
  // Pe server nu știm: eticheta se corectează după hidratare; iconul îl alege CSS-ul, deci nu clipește.
  const tema = useSyncExternalStore(subscribe, citeste, () => "inchisa" as PanouTema);
  const toggle = useCallback(() => setPanouTema(citeste() === "deschisa" ? "inchisa" : "deschisa"), []);
  return [tema, toggle];
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [tema, toggle] = usePanouTema();
  const deschisa = tema === "deschisa";
  return (
    <button
      type="button"
      onClick={toggle}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground ${className}`}
      aria-label={deschisa ? "Treci pe tema închisă" : "Treci pe tema deschisă"}
      title={deschisa ? "Tema închisă" : "Tema deschisă"}
    >
      <Moon className="pu-tema-luna h-4 w-4" aria-hidden="true" />
      <Sun className="pu-tema-soare h-4 w-4" aria-hidden="true" />
    </button>
  );
}
