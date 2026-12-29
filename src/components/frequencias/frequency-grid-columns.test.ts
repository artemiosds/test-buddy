import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTRATADOS_LAUNCH_COLUMNS,
  EFETIVOS_CAMPOS_OFICIAIS,
  EFETIVOS_CAMPOS_SMS,
  getFrequencyGridLayout,
} from "./frequency-grid-columns";

describe("contrato das colunas das grades de frequência", () => {
  it("mantém os 13 lançamentos oficiais e os 2 controles SMS dos efetivos", () => {
    expect(EFETIVOS_CAMPOS_OFICIAIS.map(({ key }) => key)).toEqual([
      "dias_trabalhados",
      "faltas_injustificadas",
      "atestado",
      "he_50",
      "he_100",
      "ferias_terco",
      "ferias_integral",
      "sal_sub_h",
      "adicional_noturno",
      "aulas_suplementares",
      "sobreaviso",
      "plantoes_extras",
      "incentivo",
    ]);
    expect(EFETIVOS_CAMPOS_SMS.map(({ key }) => key)).toEqual(["ferias", "licenca_premio"]);
  });

  it("mantém todos os nove campos de lançamento dos contratados e seus rótulos", () => {
    expect(CONTRATADOS_LAUNCH_COLUMNS.map(({ key }) => key)).toEqual([
      "dias_trabalhados",
      "dias_falta",
      "atestado",
      "he_50",
      "he_100",
      "adn",
      "plantoes",
      "sobreaviso",
      "incentivo",
    ]);
    expect(CONTRATADOS_LAUNCH_COLUMNS.map(({ header }) => header)).toEqual([
      "Dias",
      "Faltas",
      "ATT",
      "HE 50%",
      "HE 100%",
      "ADN",
      "Plantões",
      "Sobreavisos",
      "Incentivo",
    ]);
  });

  it.each(["efetivos", "contratados"] as const)(
    "não esconde campos de lançamento ao compactar a grade de %s",
    (kind) => {
      const normal = getFrequencyGridLayout(kind, false);
      const compact = getFrequencyGridLayout(kind, true);

      expect(compact.launch).toEqual(normal.launch);
      expect(compact.auxiliary).toEqual([]);
      expect(normal.auxiliary.length).toBeGreaterThan(0);
    },
  );

  it("restaura as colunas congeladas de Efetivos nos modos normal e compacto", () => {
    const normal = getFrequencyGridLayout("efetivos", false);
    const compact = getFrequencyGridLayout("efetivos", true);

    expect(normal.frozen).toEqual([
      { key: "matricula", label: "Matrícula", width: 85 },
      { key: "nome", label: "Profissional", width: 230 },
      { key: "situacao", label: "Situação", width: 110 },
      { key: "proj", label: "Proj", width: 60 },
    ]);
    expect(compact.frozen.map(({ key }) => key)).toEqual(["matricula", "nome", "situacao"]);
  });

  it("restaura as colunas congeladas de Contratados nos modos normal e compacto", () => {
    const normal = getFrequencyGridLayout("contratados", false);
    const compact = getFrequencyGridLayout("contratados", true);

    expect(normal.frozen).toEqual([
      { key: "num", label: "Nº", width: 40 },
      { key: "matricula", label: "Matrícula", width: 96 },
      { key: "nome", label: "Nome", width: 240 },
      { key: "cpf", label: "CPF", width: 120 },
    ]);
    expect(compact.frozen.map(({ key }) => key)).toEqual(["num", "matricula", "nome"]);
  });
});


describe("responsividade das colunas congeladas", () => {
  it("descongela metadados no mobile sem remover a coluna principal do nome", () => {
    const styles = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
    const mobileBlock = styles.match(
      /@media\s*\(max-width:\s*639\.98px\)\s*\{([\s\S]*?)\n\}/,
    )?.[1] ?? "";

    expect(mobileBlock).toContain(
      ".erp-grid tbody td.erp-sticky:not(.erp-sticky-primary)",
    );
    expect(mobileBlock).toContain(
      ".erp-grid tbody td.erp-sticky-last:not(.erp-sticky-primary)",
    );
    expect(mobileBlock).toContain(
      ".erp-grid thead th.erp-sticky-last:not(.erp-sticky-primary)",
    );
    expect(mobileBlock).toContain(
      ".erp-grid tfoot td.erp-sticky-last:not(.erp-sticky-primary)",
    );
    expect(styles).toContain(
      ".frequency-sheet .erp-grid .erp-sticky-primary",
    );
  });
});
