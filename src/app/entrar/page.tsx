import type { Metadata } from "next";
import { EntrarClient } from "./EntrarClient";

export const metadata: Metadata = {
  title: "Entrar — TeiFood",
  robots: { index: false, follow: false },
};

export default function Entrar() {
  return <EntrarClient />;
}
