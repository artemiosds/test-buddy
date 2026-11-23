import { describe, it, expect } from "vitest";
import { aniversarioNaData, dataCivilOriximina, eventoAniversario } from "./aniversariantes-notificacoes";

describe("alertas diários de aniversariantes", () => {
  it("respeita o dia civil de Oriximiná, não o dia UTC", () => {
    expect(dataCivilOriximina(new Date("2026-11-24T01:20:00Z"))).toEqual({
      data: "2026-11-23", mes: 11, dia: 23,
    });
    expect(dataCivilOriximina(new Date("2026-11-24T03:20:00Z")).data).toBe("2026-11-24");
  });
  it("identifica aniversariantes em 23/11 sem depender do ano de nascimento", () => {
    expect(aniversarioNaData("1995-11-23", 23, 11)).toBe(true);
    expect(aniversarioNaData("1995-11-24", 23, 11)).toBe(false);
    expect(aniversarioNaData(null, 23, 11)).toBe(false);
  });
  it("mantém identidade distinta para profissional e data, bloqueando duplicações", () => {
    expect(eventoAniversario("a", "2026-11-23")).toBe(eventoAniversario("a", "2026-11-23"));
    expect(eventoAniversario("a", "2026-11-23")).not.toBe(eventoAniversario("b", "2026-11-23"));
    expect(eventoAniversario("a", "2026-11-23")).not.toBe(eventoAniversario("a", "2027-11-23"));
  });
});
