// Arquivos do anúncio, no navegador: vão direto pro Supabase (vídeo não cabe na função da Vercel).
import { BUCKET_ANUNCIOS } from "@/lib/ads/midia";
import { createClient } from "@/lib/supabase/client";

export const MB_MAXIMO = 50;

export async function enviarArquivo(lojaId: string, arquivo: Blob, extensao: string): Promise<string> {
  const bucket = createClient().storage.from(BUCKET_ANUNCIOS);
  const caminho = `${lojaId}/${crypto.randomUUID()}.${extensao}`;
  const { error } = await bucket.upload(caminho, arquivo, { contentType: arquivo.type });
  if (error) throw new Error("Não deu pra enviar o arquivo. Tente de novo.");
  return bucket.getPublicUrl(caminho).data.publicUrl;
}

function emJpg(origem: CanvasImageSource, largura: number, altura: number): Promise<Blob> {
  // 1440 px basta pra qualquer formato e mantém o arquivo leve
  const escala = Math.min(1, 1440 / Math.max(largura, altura));
  const tela = document.createElement("canvas");
  tela.width = Math.round(largura * escala);
  tela.height = Math.round(altura * escala);
  tela.getContext("2d")!.drawImage(origem, 0, 0, tela.width, tela.height);
  return new Promise((ok, falha) => tela.toBlob((b) => (b ? ok(b) : falha(new Error("Não deu pra preparar a foto."))), "image/jpeg", 0.9));
}

/** A Meta pede JPG ou PNG: qualquer outra foto (ex.: webp do cardápio) é convertida e enviada de novo. */
export async function fotoAceita(lojaId: string, url: string): Promise<string> {
  if (/\.(jpe?g|png)(\?|$)/i.test(url)) return url;
  const imagem = await createImageBitmap(await (await fetch(url)).blob());
  return enviarArquivo(lojaId, await emJpg(imagem, imagem.width, imagem.height), "jpg");
}

export async function enviarFoto(lojaId: string, arquivo: File): Promise<string> {
  const imagem = await createImageBitmap(arquivo).catch(() => {
    throw new Error("Esse arquivo não é uma foto que dá pra usar.");
  });
  return enviarArquivo(lojaId, await emJpg(imagem, imagem.width, imagem.height), "jpg");
}

/** Um quadro do começo do vídeo vira a capa do anúncio. */
export function capaDoVideo(arquivo: File): Promise<Blob> {
  return new Promise((ok, falha) => {
    const video = document.createElement("video");
    const endereco = URL.createObjectURL(arquivo);
    const erro = () => falha(new Error("Não consegui abrir o vídeo. Use MP4."));
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = erro;
    video.onloadeddata = () => (video.currentTime = Math.min(1, video.duration / 2));
    video.onseeked = () => emJpg(video, video.videoWidth, video.videoHeight).then(ok, falha).finally(() => URL.revokeObjectURL(endereco));
    setTimeout(erro, 15_000);
    video.src = endereco;
  });
}
