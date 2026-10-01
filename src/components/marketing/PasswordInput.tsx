"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";

/** Campo de senha com mostrar/ocultar (controlado, pra servir ao login e ao cadastro). */
export function PasswordInput({
  id,
  placeholder,
  autoComplete,
  value,
  onChange,
  minLength,
}: {
  id: string;
  placeholder: string;
  autoComplete: string;
  value?: string;
  onChange?: (v: string) => void;
  minLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative mt-2">
      <Input
        id={id}
        type={show ? "text" : "password"}
        placeholder={placeholder}
        autoComplete={autoComplete}
        minLength={minLength}
        value={value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        className="h-12 rounded-lg pr-12 text-base"
      />
      <Button type="button" variant="ghost" size="icon" onClick={() => setShow((v) => !v)} className="absolute top-0.5 right-0.5 size-11" aria-label={show ? "Ocultar senha" : "Mostrar senha"}>
        {show ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}
