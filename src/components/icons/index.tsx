import type { SVGProps } from "react";

// Ícones desenhados à mão (stroke, sem lib externa) — replicam exatamente os
// SVGs das telas de referência, pra manter o mesmo peso visual em todo o site.

export function IconBack(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} {...props}>
      <path d="M12 4 7 10l5 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSearch(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx={9} cy={9} r={6} />
      <line x1={17} y1={17} x2={13.2} y2={13.2} strokeLinecap="round" />
    </svg>
  );
}

export function IconHome(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M3 9.5 10 3l7 6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 8.5V17h10V8.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconUser(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx={10} cy={7} r={3.2} />
      <path d="M4 17c1-3.5 4-5 6-5s5 1.5 6 5" strokeLinecap="round" />
    </svg>
  );
}

export function IconCart(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx={7} cy={17} r={1.3} />
      <circle cx={15} cy={17} r={1.3} />
      <path
        d="M2 3h2l1.6 9.6a1.5 1.5 0 0 0 1.5 1.4h7.3a1.5 1.5 0 0 0 1.5-1.2L18 6H4.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconList(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x={3} y={4} width={14} height={13} rx={2} />
      <line x1={6} y1={8} x2={14} y2={8} />
      <line x1={6} y1={11.5} x2={14} y2={11.5} />
    </svg>
  );
}

export function IconGrid(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x={3} y={3} width={6} height={6} rx={1.3} />
      <rect x={11} y={3} width={6} height={6} rx={1.3} />
      <rect x={3} y={11} width={6} height={6} rx={1.3} />
      <rect x={11} y={11} width={6} height={6} rx={1.3} />
    </svg>
  );
}

export function IconChart(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M3 17V3" strokeLinecap="round" />
      <path d="M3 17h14" strokeLinecap="round" />
      <path d="M6.5 14V10" strokeLinecap="round" />
      <path d="M10.5 14V7" strokeLinecap="round" />
      <path d="M14.5 14v-5.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconLogout(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M8 17H4.5A1.5 1.5 0 0 1 3 15.5v-11A1.5 1.5 0 0 1 4.5 3H8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 13.5 17 10l-4-3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 10H8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconCard(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x={2.5} y={4.5} width={15} height={11} rx={1.8} />
      <line x1={2.5} y1={8} x2={17.5} y2={8} strokeLinecap="round" />
      <line x1={5} y1={12} x2={9} y2={12} strokeLinecap="round" />
    </svg>
  );
}

export function IconClock(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx={10} cy={10} r={7.2} />
      <path d="M10 6v4.3l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconCheck(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} {...props}>
      <path d="M4.5 10.5 8 14l7.5-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconTrash(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <path
        d="M4 6h12M8 6V4.5A1 1 0 0 1 9 3.5h2A1 1 0 0 1 12 4.5V6M6 6l.6 10a1 1 0 0 0 1 1h4.8a1 1 0 0 0 1-1L14 6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconPalette(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} {...props}>
      <path
        d="M10 3a7 7 0 1 0 0 14c.9 0 1.5-.7 1.5-1.5 0-.4-.15-.75-.4-1-.25-.25-.4-.6-.4-1 0-.8.65-1.5 1.5-1.5H14a3 3 0 0 0 3-3c0-3.3-3.1-6-7-6Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={6.7} cy={9.5} r={0.9} fill="currentColor" stroke="none" />
      <circle cx={9} cy={6.3} r={0.9} fill="currentColor" stroke="none" />
      <circle cx={12.3} cy={7} r={0.9} fill="currentColor" stroke="none" />
    </svg>
  );
}
