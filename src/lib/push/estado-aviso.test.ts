import { describe, expect, it } from "vitest";
import { estadoDoAviso } from "./estado-aviso";

const base = { suportado: true, ambiente: "outro", permissao: "default", inscrito: false } as const;

describe("estadoDoAviso", () => {
  it("desligado por padrão", () => expect(estadoDoAviso(base)).toBe("desligado"));
  it("iPhone fora do app: instalar antes", () => expect(estadoDoAviso({ ...base, ambiente: "ios", suportado: false })).toBe("instalar_antes"));
  it("navegador sem push", () => expect(estadoDoAviso({ ...base, suportado: false })).toBe("sem_suporte"));
  it("permissão negada antes: explica como liberar", () => expect(estadoDoAviso({ ...base, permissao: "denied" })).toBe("bloqueado"));
  it("ligado", () => expect(estadoDoAviso({ ...base, permissao: "granted", inscrito: true })).toBe("ligado"));
  it("linha no banco sem permissão não conta como ligado", () => expect(estadoDoAviso({ ...base, inscrito: true })).toBe("desligado"));
});
