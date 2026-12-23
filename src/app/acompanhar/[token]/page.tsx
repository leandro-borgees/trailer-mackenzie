import type { Metadata } from "next";
import { AcompanharView } from "./AcompanharView";

export const metadata: Metadata = {
  title: "Acompanhe sua entrega",
  robots: { index: false, follow: false },
  referrer: "strict-origin",
};

export default async function AcompanharPage({ params }: { params: Promise<{ token: string }> }) {
  return <AcompanharView token={(await params).token} />;
}
