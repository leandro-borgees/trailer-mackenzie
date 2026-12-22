"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Payment } from "@mercadopago/sdk-react";

type Props = ComponentProps<typeof Payment>;

export interface ClienteMercadoPago {
  customerId: string;
  cardsIds: string[];
}

const CUSTOMIZACAO: Props["customization"] = {
  paymentMethods: {
    creditCard: "all",
    // o Mercado Pago não tem cartão de débito genérico no Brasil — a única
    // opção de débito é o "Débito Virtual Caixa", um produto bem específico.
    // Deixamos de fora de propósito.
    maxInstallments: 12,
  },
  visual: {
    style: {
      customVariables: {
        baseColor: "#1F5AA8",
        borderRadiusLarge: "14px",
        borderRadiusMedium: "12px",
        borderRadiusSmall: "10px",
      },
    },
  },
};

/** O <Payment> do SDK destrói e recria o formulário sempre que qualquer prop
 * muda de identidade, e a criação é assíncrona: um re-render no meio dela deixa
 * DOIS formulários empilhados. Por isso aqui todas as props são estáveis; os
 * callbacks chamam sempre a versão mais recente por ref. Só monte depois de
 * saber se há cartão salvo (`cliente` não pode mudar com o formulário na tela). */
export function BrickPagamento({
  valor,
  cliente,
  onReady,
  onSubmit,
  onError,
}: {
  valor: number;
  cliente: ClienteMercadoPago | null;
  onReady: () => void;
  onSubmit: NonNullable<Props["onSubmit"]>;
  onError: NonNullable<Props["onError"]>;
}) {
  // um id por montagem: uma criação atrasada de um formulário já fechado não
  // cai dentro do container do próximo.
  const [id] = useState(() => `paymentBrick_${Math.random().toString(36).slice(2)}`);
  const atual = useRef({ onReady, onSubmit, onError });
  const montado = useRef(false);

  useEffect(() => {
    atual.current = { onReady, onSubmit, onError };
  });
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const inicializacao = useMemo<Props["initialization"]>(
    () => ({
      amount: valor,
      ...(cliente && { payer: { customerId: cliente.customerId, cardsIds: cliente.cardsIds } }),
    }),
    [valor, cliente],
  );
  const pronto = useCallback(() => atual.current.onReady(), []);
  const enviar = useCallback<NonNullable<Props["onSubmit"]>>((dados, extra) => atual.current.onSubmit(dados, extra), []);
  const falhou = useCallback<NonNullable<Props["onError"]>>((erro) => {
    if (montado.current) atual.current.onError(erro);
  }, []);

  return (
    <Payment
      id={id}
      initialization={inicializacao}
      customization={CUSTOMIZACAO}
      onReady={pronto}
      onSubmit={enviar}
      onError={falhou}
    />
  );
}
