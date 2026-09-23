import { AssinarClient } from "./AssinarClient";

export default async function Assinar({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  const { plano } = await searchParams;
  return <AssinarClient planoInicial={plano ?? null} />;
}
