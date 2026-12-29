const CAMPOS_QUE_EVITAM_ALERTA_DIAS = [
  "atestado",
  "faltas_injustificadas",
  "dias_falta",
  "ferias",
  "licenca_premio",
  "ferias_integral",
  "plantoes_extras",
  "plantoes",
  "sobreaviso",
] as const;

function temLancamento(valor: unknown): boolean {
  if (valor == null || String(valor).trim() === "") return false;
  const numero = Number(String(valor).trim().replace(",", "."));
  return Number.isFinite(numero) && numero > 0;
}

/**
 * Reconhece lançamentos válidos que explicam a competência e evitam o falso
 * alerta de "dias não informados" quando há férias/licenças, plantões ou
 * sobreaviso preenchidos nas colunas próprias da grade.
 */
export function linhaPossuiLancamentoQueEvitaAlertaDias(linha: unknown): boolean {
  if (!linha || typeof linha !== "object") return false;
  const registro = linha as Record<string, unknown>;
  return CAMPOS_QUE_EVITAM_ALERTA_DIAS.some((campo) => temLancamento(registro[campo]));
}

/**
 * Conferência pré-envio das linhas da folha (fase 2): somente leitura e
 * nenhum achado bloqueia o envio. Os limiares são os que as grades já
 * sinalizam na célula (validate visual): valor negativo, horas acima de
 * 400h e dias/faltas acima de 31. Não há regra no código ligando os
 * lançamentos à carga horária cadastrada (c_h/jorn são só exibição),
 * portanto nenhum limiar de carga é inventado aqui.
 */
export type LinhaConferenciaPreEnvio = {
  id?: string;
  nome: string;
  cargo?: string;
  setor?: string;
  valores: Record<string, unknown>;
};

export type AchadoLinhaPreEnvio = {
  codigo:
    | "PROFISSIONAL_DUPLICADO_NA_FOLHA"
    | "VALOR_NEGATIVO"
    | "HORAS_ACIMA_DO_LIMIAR_DA_GRADE"
    | "DIAS_ACIMA_DO_LIMIAR_DA_GRADE";
  titulo: string;
  detalhe: string;
  quantidade: number;
  profissionais: Array<{ id?: string; nome: string; detalhe: string }>;
};

const ROTULOS_CAMPOS: Record<string, string> = {
  dias_trabalhados: "Dias trabalhados",
  faltas_injustificadas: "Faltas injustificadas",
  dias_falta: "Dias de falta",
  atestado: "Atestado",
  he_50: "HE 50%",
  he_100: "HE 100%",
  sal_sub_h: "Sal. substituição (h)",
  adicional_noturno: "Adicional noturno",
  adn: "Adicional noturno",
  plantoes_extras: "Plantões extras",
  plantoes: "Plantões",
  sobreaviso: "Sobreaviso",
  ferias: "Férias",
  ferias_integral: "Férias integral",
  ferias_terco: "Férias 1/3",
  licenca_premio: "Licença-prêmio",
  incentivo: "Incentivo",
  aulas_suplementares: "Aulas suplementares",
};

// Mesmos campos que as grades validam com validateHoras (> 400h).
const CAMPOS_HORAS: Record<"efetivos" | "contratados", string[]> = {
  efetivos: ["he_50", "he_100", "sal_sub_h", "adicional_noturno"],
  contratados: ["he_50", "he_100", "adn"],
};

// Mesmos campos que as grades validam com validateFalta (> 31). Em
// efetivos, dias_trabalhados recebe o mesmo limiar já usado para
// dias_trabalhados em contratados e para faltas nas duas grades.
const CAMPOS_DIAS: Record<"efetivos" | "contratados", string[]> = {
  efetivos: ["dias_trabalhados", "faltas_injustificadas"],
  contratados: ["dias_trabalhados", "dias_falta"],
};

function numeroDaCelula(valor: unknown): number | null {
  if (valor == null || String(valor).trim() === "") return null;
  const numero = Number(String(valor).trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(numero) ? numero : null;
}

function formatarNumero(numero: number): string {
  return numero.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function conferirLinhasPreEnvio(
  linhas: readonly LinhaConferenciaPreEnvio[],
  folha: "efetivos" | "contratados",
): AchadoLinhaPreEnvio[] {
  const achados: AchadoLinhaPreEnvio[] = [];

  const contagemPorId = new Map<string, { nome: string; vezes: number }>();
  for (const linha of linhas) {
    if (!linha.id) continue;
    const atual = contagemPorId.get(linha.id);
    contagemPorId.set(linha.id, { nome: linha.nome, vezes: (atual?.vezes ?? 0) + 1 });
  }
  const duplicados = [...contagemPorId.entries()]
    .filter(([, info]) => info.vezes > 1)
    .map(([id, info]) => ({
      id,
      nome: info.nome,
      detalhe: `Aparece ${info.vezes} vezes nesta folha. Confira se é duplicidade antes de enviar; o salvamento recusa linha duplicada nova.`,
    }));
  if (duplicados.length) {
    achados.push({
      codigo: "PROFISSIONAL_DUPLICADO_NA_FOLHA",
      titulo: "Profissional duplicado na folha",
      detalhe: "Confira as linhas repetidas abaixo. Este aviso não impede o envio.",
      quantidade: duplicados.length,
      profissionais: duplicados,
    });
  }

  const negativos: AchadoLinhaPreEnvio["profissionais"] = [];
  const horasAltas: AchadoLinhaPreEnvio["profissionais"] = [];
  const diasAltos: AchadoLinhaPreEnvio["profissionais"] = [];
  for (const linha of linhas) {
    const problemasNegativos: string[] = [];
    for (const [campo, valor] of Object.entries(linha.valores)) {
      const numero = numeroDaCelula(valor);
      if (numero != null && numero < 0) {
        problemasNegativos.push(`${ROTULOS_CAMPOS[campo] ?? campo}: ${formatarNumero(numero)}`);
      }
    }
    if (problemasNegativos.length) {
      negativos.push({ id: linha.id, nome: linha.nome, detalhe: problemasNegativos.join(" · ") });
    }
    const problemasHoras = CAMPOS_HORAS[folha].flatMap((campo) => {
      const numero = numeroDaCelula(linha.valores[campo]);
      return numero != null && numero > 400
        ? [`${ROTULOS_CAMPOS[campo] ?? campo}: ${formatarNumero(numero)}h`]
        : [];
    });
    if (problemasHoras.length) {
      horasAltas.push({ id: linha.id, nome: linha.nome, detalhe: problemasHoras.join(" · ") });
    }
    const problemasDias = CAMPOS_DIAS[folha].flatMap((campo) => {
      const numero = numeroDaCelula(linha.valores[campo]);
      return numero != null && numero > 31
        ? [`${ROTULOS_CAMPOS[campo] ?? campo}: ${formatarNumero(numero)}`]
        : [];
    });
    if (problemasDias.length) {
      diasAltos.push({ id: linha.id, nome: linha.nome, detalhe: problemasDias.join(" · ") });
    }
  }
  if (negativos.length) {
    achados.push({
      codigo: "VALOR_NEGATIVO",
      titulo: "Valor negativo lançado",
      detalhe: "A grade sinaliza valor negativo como erro de lançamento. Confira abaixo; este aviso não impede o envio.",
      quantidade: negativos.length,
      profissionais: negativos,
    });
  }
  if (horasAltas.length) {
    achados.push({
      codigo: "HORAS_ACIMA_DO_LIMIAR_DA_GRADE",
      titulo: "Horas acima de 400h no mês",
      detalhe: "Valor incomum pelo critério que a grade já sinaliza (> 400h). Confira se não é erro de digitação; este aviso não impede o envio.",
      quantidade: horasAltas.length,
      profissionais: horasAltas,
    });
  }
  if (diasAltos.length) {
    achados.push({
      codigo: "DIAS_ACIMA_DO_LIMIAR_DA_GRADE",
      titulo: "Dias ou faltas acima de 31",
      detalhe: "Acima do limiar que a grade já sinaliza (> 31). Confira se não é erro de digitação; este aviso não impede o envio.",
      quantidade: diasAltos.length,
      profissionais: diasAltos,
    });
  }
  return achados;
}
