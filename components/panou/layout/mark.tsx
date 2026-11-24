import { GlassMark } from "@/components/site/mark";

const SIZES = { xs: 16, sm: 21, md: 24, lg: 34 } as const;

/**
 * Marca MERIDIAN în panou: globul din `lib/brand/mark.mjs`, în discul de sticlă
 * de pe site (discul are 1,5× mărimea mărcii: xs 24px, sm 32px, md 36px).
 *
 * Culoarea vine din text (`currentColor`): albă pe tema închisă, cerneală pe
 * cea deschisă; inelul trece din albastrul mărcii în ea. În panou reflexia
 * trece doar la hover (o unealtă nu se mișcă singură în colțul ochiului);
 * `ambient` e pentru pagina de login. Fără stare, deci merge și pe server.
 */
export function PanouMark({ size = "md", motion = "hover" }: { size?: keyof typeof SIZES; motion?: "ambient" | "hover" }) {
  return <GlassMark size={SIZES[size]} motion={motion} className="text-foreground" />;
}
