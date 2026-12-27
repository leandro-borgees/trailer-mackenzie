// Gera os ícones do app a partir do logo. Rode sempre que public/marca/marca.webp mudar:
//   node scripts/gerar-icones.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const FUNDO = "#efe2cf";
const hash = (arquivo) => createHash("sha1").update(readFileSync(arquivo)).digest("hex").slice(0, 8);
const destino = process.argv[2] ?? "public/icons";

// `miolo` = quanto do quadrado o logo ocupa; o maskable precisa de mais margem (o Android recorta)
async function icone(nome, lado, miolo) {
  const logo = await sharp("public/marca/marca.webp").trim().resize(Math.round(lado * miolo), Math.round(lado * miolo), { fit: "inside" }).toBuffer();
  await sharp({ create: { width: lado, height: lado, channels: 4, background: FUNDO } })
    .composite([{ input: logo, gravity: "centre" }])
    .png({ palette: true, colours: 32, dither: 0 })
    .toFile(`${destino}/${nome}`);
}

await icone("icon-192.png", 192, 0.72);
await icone("icon-512.png", 512, 0.72);
await icone("icon-512-maskable.png", 512, 0.56);

if (destino === "public/icons") {
  const versao = { logo: hash("public/marca/marca.webp"), icones: hash("public/icons/icon-512.png") };
  writeFileSync("src/lib/app/icones-versao.json", `${JSON.stringify(versao, null, 2)}\n`);
  // o endereço muda junto com o desenho, senão o celular guarda o ícone antigo
  const manifesto = readFileSync("public/manifest.json", "utf8").replace(/(\/icons\/[\w-]+\.png)(\?v=\w+)?/g, `$1?v=${versao.icones}`);
  writeFileSync("public/manifest.json", manifesto);
}
