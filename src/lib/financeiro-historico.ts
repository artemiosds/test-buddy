export type ItemResumoFinanceiro = { rotulo: string; valor: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};

function numero(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string" || !v.trim()) return null;
  const texto = v.trim();
  const normalizado = texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}

function moeda(v: unknown, sufixo = ""): string | null {
  const n = numero(v);
  return n === null ? null : `${n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${sufixo}`;
}

/** Produz um resumo legível sem completar campos ausentes com valores padrão. */
export function resumirSnapshotFinanceiro(raw: unknown): ItemResumoFinanceiro[] {
  const raiz = obj(raw);
  const p = obj(raiz.financeiro ?? raw);
  const itens: ItemResumoFinanceiro[] = [];
  const adicionarMoeda = (chave: string, rotulo: string, sufixo = "") => {
    const valor = moeda(p[chave], sufixo);
    if (valor !== null) itens.push({ rotulo, valor });
  };

  adicionarMoeda("salario_minimo", "Salário mínimo");
  adicionarMoeda("valor_he50", "Hora extra 50%", p.modo_horas === "unitario" ? " / hora" : "");
  adicionarMoeda("valor_he100", "Hora extra 100%", p.modo_horas === "unitario" ? " / hora" : "");
  adicionarMoeda("valor_adn", "Adicional noturno", p.modo_horas === "unitario" ? " / hora" : "");
  adicionarMoeda("valor_plantao", "Plantão");
  adicionarMoeda("valor_sobreaviso", "Sobreaviso");

  if (typeof p.divisor_modo === "string") {
    itens.push({
      rotulo: "Divisor de horas",
      valor: p.divisor_modo === "fixo" ? `Fixo: ${numero(p.divisor_fixo) ?? "não informado"}h` : "Carga semanal × 5",
    });
  }
  for (const [chave, rotulo] of [["rpps_pct", "RPPS"], ["iss_pct", "ISS"]] as const) {
    const n = numero(p[chave]);
    if (n !== null) itens.push({ rotulo: `${rotulo} (%)`, valor: `${n.toLocaleString("pt-BR")}%` });
  }

  const cargos = obj(p.cargos);
  const niveis = obj(p.niveis);
  if (Object.keys(cargos).length) itens.push({ rotulo: "Cargos com regra própria", valor: String(Object.keys(cargos).length) });
  if (Object.keys(niveis).length) itens.push({ rotulo: "Níveis configurados", valor: String(Object.keys(niveis).length) });
  if (Array.isArray(p.inss_faixas)) itens.push({ rotulo: "Faixas de INSS", valor: String(p.inss_faixas.length) });
  if (Array.isArray(p.irrf_faixas)) itens.push({ rotulo: "Faixas de IRRF", valor: String(p.irrf_faixas.length) });
  return itens;
}

export type SalarioSnapshotResumo = {
  profissionalId: string;
  salarioBase: string;
  cargoId: string;
  cargaSemanal: string;
};

/** Lê salários individuais efetivamente capturados no snapshot, sem consultar o cadastro atual. */
export function resumirSalariosSnapshot(raw: unknown): SalarioSnapshotResumo[] {
  const salarios = obj(raw);
  return Object.entries(salarios).map(([profissionalId, valor]) => {
    const s = obj(valor);
    const salarioBase = moeda(s.salario_base) ?? "Não registrado";
    const carga = numero(s.carga);
    return {
      profissionalId,
      salarioBase,
      cargoId: typeof s.cargo_id === "string" ? s.cargo_id : "Não registrado",
      cargaSemanal: carga === null ? "Não registrada" : `${carga.toLocaleString("pt-BR")}h`,
    };
  }).sort((a, b) => a.profissionalId.localeCompare(b.profissionalId));
}

const ROTULOS: Record<string, string> = {
  salario_minimo: "Salário mínimo",
  valor_he50: "Hora extra 50%",
  valor_he100: "Hora extra 100%",
  valor_adn: "Adicional noturno",
  valor_plantao: "Plantão",
  valor_sobreaviso: "Sobreaviso",
  modo_horas: "Modo de cálculo das horas",
  divisor_modo: "Divisor de horas",
  divisor_fixo: "Divisor fixo",
  inss_faixas: "Faixas de INSS",
  irrf_faixas: "Faixas de IRRF",
  rpps_pct: "RPPS",
  iss_pct: "ISS",
  cargos: "Regras por cargo",
  niveis: "Regras por nível",
  salario_base: "Salário base",
  nivel_escolaridade: "Nível de escolaridade",
};

export function rotuloAuditoriaFinanceira(tabela: string): string {
  switch (tabela) {
    case "folha_financeira_parametros": return "Parâmetros gerais da folha";
    case "folha_financeira_nivel_cargo": return "Nível de escolaridade do cargo";
    case "folha_financeira_sincronizacao": return "Sincronização de salários";
    default: return "Alteração financeira";
  }
}

export function resumoAuditoriaFinanceira(tabela: string, contexto: unknown): string {
  const c = obj(contexto);
  if (tabela === "folha_financeira_sincronizacao") {
    const n = numero(c.profissionais_atualizados);
    return n === null ? "Sincronização registrada" : `${n} profissional(is) atualizado(s)`;
  }
  if (tabela === "folha_financeira_nivel_cargo") {
    const cargo = typeof c.cargo === "string" ? c.cargo : "Cargo não identificado";
    return `${cargo} · nível de escolaridade`;
  }
  const alterados = Array.isArray(c.parametros_alterados)
    ? c.parametros_alterados.filter((x): x is string => typeof x === "string")
    : [];
  if (!alterados.length) return "Alteração de parâmetros registrada";
  const nomes = alterados.map((k) => ROTULOS[k] ?? k.replace(/_/g, " "));
  const exibidos = nomes.slice(0, 4).join(", ");
  return nomes.length > 4 ? `${exibidos} e mais ${nomes.length - 4}` : exibidos;
}
