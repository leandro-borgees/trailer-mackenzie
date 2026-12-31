import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-demo/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Fora do código do app (build local da Vercel e scripts soltos de cadastro de fotos).
    ".vercel/**",
    "fotos_produtos/**",
    // cópia estática de um pacote (maplibre-gl), não código do app.
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
