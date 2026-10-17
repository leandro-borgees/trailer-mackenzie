// Rota PROVISÓRIA do webhook da 99Food: só responde 200 pro portal conseguir validar o endereço.
// Não grava nada. Trocar pelo tratamento real (orderNew etc.) quando tivermos o YAML OpenAPI.
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true });
}

export async function POST() {
  return Response.json({ ok: true });
}
