// Version desplegada: la app instalada la consulta para ofrecer "Actualizar".
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD_ID || 'dev' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
