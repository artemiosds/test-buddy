import { describe, expect, it } from "vitest";
import {
  CAMPOS_SENSIVEIS_CADASTRO,
  escopoUnidadesRelatorio,
  podeDadosSalariais,
  podeDadosSensiveis,
} from "./relatorios-permissoes";
import {
  catalogoPermitido,
  sanitizarBlocks,
} from "./relatorio-inteligente/catalog";
import { importarModeloJson } from "./relatorio-inteligente/modelos";
import type { BlockConfig } from "./relatorio-inteligente/tipos";

const comPermissoes = (...codigos: string[]) => ({
  isMaster: false,
  has: (codigo: string) => codigos.includes(codigo),
});

describe("podeDadosSalariais / podeDadosSensiveis", () => {
  it("MASTER pode tudo, mesmo sem código de permissão", () => {
    expect(podeDadosSalariais({ isMaster: true })).toBe(true);
    expect(podeDadosSensiveis({ isMaster: true })).toBe(true);
  });

  it("permissão salarial abre salário e a trava de sensíveis", () => {
    expect(podeDadosSalariais(comPermissoes("piso.visualizar"))).toBe(true);
    expect(podeDadosSalariais(comPermissoes("profissional.dados_salariais"))).toBe(true);
    expect(podeDadosSensiveis(comPermissoes("piso.visualizar"))).toBe(true);
    expect(podeDadosSensiveis(comPermissoes("profissional.dados_salariais"))).toBe(true);
  });

  it("relatorio.visualizar/exportar sozinhos não abrem salário nem sensíveis", () => {
    const quem = comPermissoes("relatorio.visualizar", "relatorio.exportar");
    expect(podeDadosSalariais(quem)).toBe(false);
    expect(podeDadosSensiveis(quem)).toBe(false);
  });

  it("relatorio.dados_sensiveis, se um dia existir, abre só a trava sensível", () => {
    const quem = comPermissoes("relatorio.dados_sensiveis");
    expect(podeDadosSensiveis(quem)).toBe(true);
    expect(podeDadosSalariais(quem)).toBe(false);
  });

  it("campos sensíveis do cadastro incluem documento e banco, não o CPF mascarado", () => {
    for (const campo of ["rg", "pis_pasep", "cns", "banco", "agencia", "conta_corrente"]) {
      expect(CAMPOS_SENSIVEIS_CADASTRO.has(campo)).toBe(true);
    }
    expect(CAMPOS_SENSIVEIS_CADASTRO.has("cpf")).toBe(false);
    expect(CAMPOS_SENSIVEIS_CADASTRO.has("nome_completo")).toBe(false);
  });
});

describe("escopoUnidadesRelatorio", () => {
  it("MASTER vê a rede toda", () => {
    expect(escopoUnidadesRelatorio({ perfil_codigo: "MASTER", is_master: true, unidades: ["u1"] })).toBeNull();
  });

  it("GESTOR amplo sem restrição; vínculo do MASTER restringe", () => {
    expect(escopoUnidadesRelatorio({ perfil_codigo: "GESTOR", unidades: [] })).toBeNull();
    expect(escopoUnidadesRelatorio({ perfil_codigo: "GESTOR", unidades: ["u1"] })).toEqual(["u1"]);
  });

  it("CONSULTA/ADMINISTRATIVO limitados; sem vínculo, nenhuma unidade", () => {
    expect(escopoUnidadesRelatorio({ perfil_codigo: "CONSULTA", unidades: ["u2"] })).toEqual(["u2"]);
    expect(escopoUnidadesRelatorio({ perfil_codigo: "CONSULTA", unidades: [] })).toEqual([]);
    expect(escopoUnidadesRelatorio({ perfil_codigo: "ADMINISTRATIVO", unidades: [] })).toEqual([]);
    expect(escopoUnidadesRelatorio({ perfil_codigo: "DIRETOR_UNIDADE", unidades: [] })).toEqual([]);
  });

  it("usuário não carregado é escopo vazio, nunca rede toda", () => {
    expect(escopoUnidadesRelatorio(null)).toEqual([]);
    expect(escopoUnidadesRelatorio(undefined)).toEqual([]);
  });
});

describe("catalogoPermitido / sanitizarBlocks", () => {
  it("sem permissão salarial some o bloco salarial e os campos salário/CPF", () => {
    const catalogo = catalogoPermitido(false);
    expect(catalogo.some((b) => b.id === "dados_salariais")).toBe(false);
    const cadastro = catalogo.find((b) => b.id === "cadastro_profissionais");
    const campos = cadastro?.fields.map((f) => f.id) ?? [];
    expect(campos).toContain("nome_completo");
    expect(campos).not.toContain("cpf");
    expect(campos).not.toContain("salario_base");
    expect(campos).not.toContain("vencimento_liquido");
  });

  it("com permissão salarial o catálogo é o completo", () => {
    const catalogo = catalogoPermitido(true);
    expect(catalogo.some((b) => b.id === "dados_salariais")).toBe(true);
    const cadastro = catalogo.find((b) => b.id === "cadastro_profissionais");
    expect(cadastro?.fields.map((f) => f.id)).toContain("cpf");
  });

  const modeloComSalario: BlockConfig[] = [
    {
      blockId: "dados_salariais",
      fields: ["nome_completo", "cpf", "salario_bruto"],
      sort: { fieldId: "salario_bruto", dir: "desc" },
    },
    {
      blockId: "cadastro_profissionais",
      fields: ["nome_completo", "cpf", "salario_base", "cargo"],
      sort: { fieldId: "cpf", dir: "asc" },
      groupBy: ["cargo", "cpf"],
      charts: [
        { id: "c1", tipo: "barra", xField: "cargo", yField: "salario_base" },
      ],
    },
    { blockId: "bloco_que_nao_existe", fields: ["x"], sort: null },
  ];

  it("sanitizar sem permissão remove bloco, campos, ordenação, grupo e gráfico sensíveis", () => {
    const { blocks, removidos } = sanitizarBlocks(modeloComSalario, false);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].blockId).toBe("cadastro_profissionais");
    expect(blocks[0].fields).toEqual(["nome_completo", "cargo"]);
    expect(blocks[0].sort).toBeNull();
    expect(blocks[0].groupBy).toEqual(["cargo"]);
    expect(blocks[0].charts).toBeUndefined();
    expect(removidos.length).toBeGreaterThan(0);
  });

  it("sanitizar com permissão mantém salário/CPF e só descarta o desconhecido", () => {
    const { blocks } = sanitizarBlocks(modeloComSalario, true);
    expect(blocks.map((b) => b.blockId)).toEqual([
      "dados_salariais",
      "cadastro_profissionais",
    ]);
    expect(blocks[0].fields).toContain("salario_bruto");
    expect(blocks[1].fields).toContain("cpf");
  });
});

describe("importarModeloJson revalidado", () => {
  const json = (blocks: BlockConfig[]) =>
    JSON.stringify({
      nome: "Modelo teste",
      tipo: "personalizado",
      blocks,
      textFilter: "",
      formato: "pdf",
    });

  it("sem permissão, importa removendo o sensível e relatando", () => {
    const { modelo, removidos } = importarModeloJson(
      json([
        { blockId: "dados_salariais", fields: ["nome_completo", "salario_bruto"], sort: null },
        { blockId: "cadastro_profissionais", fields: ["nome_completo", "cpf"], sort: null },
      ]),
      false,
    );
    expect(modelo.blocks.map((b) => b.blockId)).toEqual(["cadastro_profissionais"]);
    expect(modelo.blocks[0].fields).toEqual(["nome_completo"]);
    expect(removidos.length).toBeGreaterThan(0);
  });

  it("sem permissão, modelo só salarial é recusado", () => {
    expect(() =>
      importarModeloJson(
        json([{ blockId: "dados_salariais", fields: ["nome_completo", "salario_bruto"], sort: null }]),
        false,
      ),
    ).toThrow(/recusado/);
  });

  it("com permissão, modelo salarial importa inteiro", () => {
    const { modelo, removidos } = importarModeloJson(
      json([{ blockId: "dados_salariais", fields: ["nome_completo", "cpf", "salario_bruto"], sort: null }]),
      true,
    );
    expect(modelo.blocks[0].fields).toEqual(["nome_completo", "cpf", "salario_bruto"]);
    expect(removidos).toEqual([]);
  });
});
