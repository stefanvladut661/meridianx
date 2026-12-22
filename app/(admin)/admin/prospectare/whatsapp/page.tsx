import type { Metadata } from "next";
import { WhatsAppScreen } from "@/components/panou/prospectare/whatsapp-screen";
import { aziBucuresti, citesteCanale, citesteConturiWhatsapp, citestePaginaWhatsapp, citesteSetari } from "@/lib/prospectare/citire";
import { requireAdmin } from "../../_components/require-admin";

export const metadata: Metadata = { title: "WhatsApp — MERIDIAN Prospectare", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Câte firme se văd odată; „Arată încă” mai adaugă atâtea. */
const PAS = 60;
const MAXIM = 2000;

/** /admin/prospectare/whatsapp — toate firmele gata de trimis, fără programare și fără limită (migrarea 41). */
export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const cerute = Number((await searchParams).cate);
  const cate = Number.isInteger(cerute) && cerute > 0 ? Math.min(cerute, MAXIM) : PAS;
  const { azi } = aziBucuresti();
  const [pagina, conturi, setari, canale] = await Promise.all([citestePaginaWhatsapp(cate), citesteConturiWhatsapp(), citesteSetari(), citesteCanale()]);
  const wa = canale.ok ? canale.data.find((c) => c.canal === "whatsapp") : undefined;

  return (
    <WhatsAppScreen
      azi={azi}
      pagina={pagina.ok ? pagina.data : null}
      eroarePagina={pagina.ok ? null : pagina.message}
      cate={cate}
      pas={PAS}
      conturi={conturi.ok ? conturi.data : null}
      eroareConturi={conturi.ok ? null : conturi.message}
      sablon={setari.ok ? (setari.data.sablon_whatsapp_primul ?? "") : ""}
      deschide={setari.ok ? setari.data.whatsapp_deschide : "laptop"}
      eroareSetari={setari.ok ? null : setari.message}
      suspendat={wa && !wa.activ ? (wa.motiv ?? "") : null}
    />
  );
}
