export type NotaFiscal = {
  id: string;
  pedido_id: string;
  ambiente: "homologacao" | "producao";
  status: "pendente" | "processando" | "autorizada" | "rejeitada" | "cancelada";
  numero: string | null;
  serie: string | null;
  motivo_rejeicao: string | null;
  autorizada_em: string | null;
  criado_em: string;
  cupom: string | null; // DANFE no site do Focus
};
export type EstadoFiscal = {
  ativo: boolean; // a plataforma tem o token do emissor
  cadastrada: boolean;
  certificadoValidade: string | null;
  cscProducao: boolean;
  cscHomologacao: boolean;
  tokenHomologacao: boolean;
  tokenProducao: boolean;
  notas: NotaFiscal[];
};
