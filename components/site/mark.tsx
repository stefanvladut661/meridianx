import { useId } from "react";
import {
  ACTIVE_MARK,
  BRAND_BLUE,
  GLOB_CHEVRON,
  GRADIENT,
  RING,
  STRAIGHT_CHEVRON,
  STROKE,
  VECHI,
} from "@/lib/brand/mark.mjs";
import styles from "./mark.module.css";

/**
 * Marca MERIDIAN. Geometria și cele trei variante sunt descrise în
 * `lib/brand/mark.mjs`; aici doar se desenează.
 *
 * Totul pleacă din `currentColor`: săgeata are culoarea textului, iar
 * degradeul inelului merge de la albastrul mărcii la aceeași culoare.
 * Pe fundal închis (video, poarta) iese albastru → alb, ca în logo; pe
 * hârtia de la software iese albastru → aproape negru, deci marca nu
 * dispare pe fundal deschis.
 */
export type MarkVariant = "glob" | "egal" | "vechi";

export function Mark({
  className = "",
  size = 28,
  variant = ACTIVE_MARK as MarkVariant,
}: {
  className?: string;
  size?: number;
  variant?: MarkVariant;
}) {
  // Un id per instanță: dacă prima marcă din pagină e ascunsă (display:
  // none pe mobil), un degrade cu id comun n-ar mai randa nicăieri.
  const gradientId = `mk${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (variant === "vechi") {
    return (
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className={className}
        role="img"
        aria-label="MERIDIAN"
        fill="none"
      >
        <circle
          cx="50"
          cy="50"
          r={VECHI.r}
          stroke="currentColor"
          strokeWidth={VECHI.ringWidth}
          strokeDasharray={VECHI.dasharray}
          strokeDashoffset={VECHI.dashoffset}
        />
        <path
          d={VECHI.chevron}
          stroke="currentColor"
          strokeWidth={VECHI.chevronWidth}
          strokeLinejoin="miter"
          strokeLinecap="butt"
        />
      </svg>
    );
  }

  const glob = variant === "glob";
  return (
    <svg
      viewBox="-600 -600 1200 1200"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="MERIDIAN"
      fill="none"
    >
      {glob && (
        <defs>
          <linearGradient
            id={gradientId}
            gradientUnits="userSpaceOnUse"
            x1={GRADIENT.x1}
            y1={GRADIENT.y1}
            x2={GRADIENT.x2}
            y2={GRADIENT.y2}
          >
            <stop offset="0" stopColor={BRAND_BLUE} />
            <stop offset={GRADIENT.mid} stopColor="currentColor" />
          </linearGradient>
        </defs>
      )}
      <path d={RING} fill={glob ? `url(#${gradientId})` : "currentColor"} />
      <path
        d={glob ? GLOB_CHEVRON : STRAIGHT_CHEVRON}
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinejoin="miter"
        strokeMiterlimit={10}
        strokeLinecap="butt"
      />
    </svg>
  );
}

/**
 * Marca într-un disc de sticlă cu o muchie de lumină.
 *
 * - `ambient` (poarta, video): lumina se rotește încet pe muchie și o
 *   reflexie trece din când în când peste disc.
 * - `hover` (software, subsoluri): muchia stă pe loc, reflexia trece o
 *   singură dată, sub 400ms, când treci cu mouse-ul sau ajungi cu
 *   tastatura pe link — software-ul nu are animații ambientale.
 *
 * Sub reduced-motion discul rămâne, fără nicio mișcare. Pe touch, lumina
 * face o singură tură la încărcare, apoi se oprește (vezi bugetul de
 * compozitare din globals.css).
 */
export function GlassMark({
  size = 24,
  motion = "ambient",
  variant,
  className = "",
}: {
  /** Mărimea mărcii; discul are 1,5× atât. */
  size?: number;
  motion?: "ambient" | "hover";
  variant?: MarkVariant;
  className?: string;
}) {
  const box = Math.round(size * 1.5);
  return (
    <span
      className={`${styles.glass} ${motion === "ambient" ? styles.ambient : styles.hover} ${className}`}
      style={{ width: box, height: box }}
    >
      <Mark size={size} variant={variant} className={styles.mark} />
    </span>
  );
}

export function Wordmark({
  className = "",
  size = 26,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <GlassMark size={size} motion="hover" />
      <span
        className="font-md-display text-[0.95em] font-semibold tracking-[0.2em]"
        style={{ letterSpacing: "0.2em" }}
      >
        MERIDIAN
      </span>
    </span>
  );
}
