import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { descarcaCaptura } from "@/lib/prospectare/capturi";
import { getAdminUser } from "@/lib/supabase/clients";

/**
 * GET /admin/prospectare/captura/<firma>?v=<captura_la>: captura demo-ului, din stocarea privată, doar cu sesiune
 * de admin. `v` se schimbă odată cu captura, deci browserul o poate ține minte (rândul din listă, apoi copierea).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!(await getAdminUser())) return new NextResponse(null, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new NextResponse(null, { status: 404 });
  const captura = await descarcaCaptura(id.data);
  if (!captura.ok) return new NextResponse(null, { status: 502 });
  if (!captura.data) return new NextResponse(null, { status: 404 });
  return new NextResponse(captura.data, {
    headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400" },
  });
}
