import { describe, expect, it } from "vitest";
import { telaInicialDoPerfil } from "./tela-inicial-perfil";

describe("tela inicial por perfil", () => {
  it("cada perfil abre na sua tarefa principal", () => {
    expect(telaInicialDoPerfil("MASTER", []).destino).toBe("/");
    expect(telaInicialDoPerfil("GESTOR", ["frequencia.aprovar"]).destino).toBe("/aprovacoes");
    expect(telaInicialDoPerfil("DIRETOR_UNIDADE", ["frequencia.visualizar"]).destino)
      .toBe("/frequencias");
    expect(telaInicialDoPerfil("ADMINISTRATIVO", ["frequencia.visualizar", "frequencia.editar"]).destino)
      .toBe("/frequencias");
    expect(telaInicialDoPerfil("CONSULTA", ["profissional.visualizar"]).destino)
      .toBe("/profissionais");
  });

  it("sem a permissão da tarefa principal, cai para a próxima permitida ou Início", () => {
    expect(telaInicialDoPerfil("GESTOR", ["frequencia.visualizar"]).destino).toBe("/frequencias");
    expect(telaInicialDoPerfil("GESTOR", []).destino).toBe("/");
    expect(telaInicialDoPerfil("DIRETOR DE UNIDADE", ["pendencia.visualizar"]).destino)
      .toBe("/pendencias");
    expect(telaInicialDoPerfil("ADMINISTRATIVO", ["pendencia.gerenciar"]).destino)
      .toBe("/pendencias");
    expect(telaInicialDoPerfil("CONSULTA", ["frequencia.visualizar"]).destino).toBe("/frequencias");
    expect(telaInicialDoPerfil("CONSULTA", []).destino).toBe("/");
  });

  it("variações de código e perfis fora dos cinco principais", () => {
    expect(telaInicialDoPerfil("administrador_master", []).destino).toBe("/");
    expect(telaInicialDoPerfil("ADMIN_SMS", ["frequencia.aprovar"]).destino).toBe("/");
    expect(telaInicialDoPerfil(null, []).destino).toBe("/");
    expect(telaInicialDoPerfil(undefined, [], true).destino).toBe("/");
  });
});
