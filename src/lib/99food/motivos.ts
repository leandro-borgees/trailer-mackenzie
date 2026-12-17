// Motivos de cancelamento aceitos pela API da 99Food. `soLoja` = só vale com entrega da própria loja.
const MOTIVOS = [
  { codigo: "1010", descricao: "Item esgotado" },
  { codigo: "1020", descricao: "Loja fechada hoje" },
  { codigo: "1030", descricao: "Loja sem capacidade para preparar agora" },
  { codigo: "1040", descricao: "Acidente ou falta de luz, água ou gás" },
  { codigo: "1050", descricao: "Problema com o cliente" },
  { codigo: "1060", descricao: "Sem entregador", soLoja: true },
  { codigo: "1070", descricao: "Cardápio desatualizado" },
  { codigo: "1071", descricao: "Endereço fora da área de entrega", soLoja: true },
  { codigo: "1072", descricao: "Endereço em área de risco", soLoja: true },
  { codigo: "1073", descricao: "Suspeita de fraude ou trote" },
  { codigo: "1074", descricao: "Dúvida sobre taxas ou promoções" },
  { codigo: "1080", descricao: "Outro motivo informado pela loja" },
];

export function motivosPara(entregaDaLoja: boolean): { codigo: string; descricao: string }[] {
  return MOTIVOS.filter((m) => entregaDaLoja || !m.soLoja).map(({ codigo, descricao }) => ({ codigo, descricao }));
}
