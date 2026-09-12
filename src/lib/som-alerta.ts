/** Toca um "ding-dong" curto pra chamar atenção pro pedido novo — gerado via
 * Web Audio API, sem depender de nenhum arquivo de áudio. Se o navegador
 * bloquear (política de autoplay) ou a API não existir, falha em silêncio. */
export function tocarAlertaPedido() {
  try {
    const AudioContextCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();

    [880, 1108].forEach((freq, i) => {
      const inicio = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, inicio);
      gain.gain.exponentialRampToValueAtTime(0.25, inicio + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + 0.36);
    });

    setTimeout(() => ctx.close(), 700);
  } catch {
    // autoplay bloqueado ou API indisponível — segue só com o aviso visual.
  }
}
