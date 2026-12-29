/**
 * Comparativo com a competência anterior na aprovação (módulo puro,
 * somente leitura). Mostra quem entrou, quem saiu e quem mudou de dias
 * trabalhados ou de horas lançadas (HE 50% + HE 100% + adicional noturno)
 * em relação à folha da mesma unidade/tipo no mês anterior.
 *
 * A carga horária semanal cadastrada do profissional é um dado atual do
 * cadastro, sem retrato mensal nas linhas da folha; por isso ela não é
 * comparada mês a mês aqui — comparar o mesmo valor atual dos dois lados
 * inventaria uma igualdade que o sistema não registra. O que muda na folha
 * e está registrado é dias e horas lançadas.
 *
 * Nada aqui bloqueia a aprovação: é conferência informativa.
 */
import { parseNumeroPtBr } from "./numero-ptbr";

export type LinhaComparativo = {
  profissional_id: string;
  nome: string;
  matricula?: string | null;
  dias_trabalhados?: unknown;
  he_50?: unknown;
  he_100?: unknown;
  /** Efetivos: adicional_noturno; contratados: adn. */
  adicional_noturno?: unknown;
  adn?: unknown;
};

export type ProfissionalComparativo = {
  profissionalId: string;
  nome: string;
  matricula: string | null;
  diasAnterior: number | null;
  diasAtual: number | null;
  horasAnterior: number | null;
  horasAtual: number | null;
  /** Diferença (atual − anterior); null quando entrou/saiu (sem os dois lados). */
  diasDelta: number | null;
  horasDelta: number | null;
  mudouDias: boolean;
  mudouHoras: boolean;
};

export type ComparativoAprovacao = {
  /** Competência anterior encontrada e com folha da mesma unidade/tipo. */
  temAnterior: boolean;
  entraram: ProfissionalComparativo[];
  sairam: ProfissionalComparativo[];
  mudaram: ProfissionalComparativo[];
  semMudanca: number;
  /** Entraram + saíram + mudaram: total de diferenças para destacar. */
  totalDiferencas: number;
  totalAtual: number;
  totalAnterior: number;
  diasAtual: number;
  diasAnterior: number;
  horasAtual: number;
  horasAnterior: number;
};

const numero = (v: unknown) => parseNumeroPtBr(v);
const horas = (l: LinhaComparativo) =>
  numero(l.he_50) + numero(l.he_100) + numero(l.adicional_noturno ?? l.adn);
const dias = (l: LinhaComparativo) => numero(l.dias_trabalhados);

/** Uma linha por profissional (a última recebida prevalece, como na prévia). */
function porProfissional(linhas: readonly LinhaComparativo[]) {
  const mapa = new Map<string, LinhaComparativo>();
  for (const l of linhas) if (l.profissional_id) mapa.set(l.profissional_id, l);
  return mapa;
}

const ordenar = (a: ProfissionalComparativo, b: ProfissionalComparativo) =>
  a.nome.localeCompare(b.nome, "pt-BR");

function profissional(
  id: string,
  nome: string,
  matricula: string | null,
  antes: LinhaComparativo | null,
  agora: LinhaComparativo | null,
): ProfissionalComparativo {
  const diasAnterior = antes ? dias(antes) : null;
  const diasAtual = agora ? dias(agora) : null;
  const horasAnterior = antes ? horas(antes) : null;
  const horasAtual = agora ? horas(agora) : null;
  const diasDelta =
    diasAnterior !== null && diasAtual !== null ? diasAtual - diasAnterior : null;
  const horasDelta =
    horasAnterior !== null && horasAtual !== null ? horasAtual - horasAnterior : null;
  return {
    profissionalId: id,
    nome: nome || "Profissional sem nome",
    matricula,
    diasAnterior,
    diasAtual,
    horasAnterior,
    horasAtual,
    diasDelta,
    horasDelta,
    mudouDias: diasDelta !== null && diasDelta !== 0,
    mudouHoras: horasDelta !== null && horasDelta !== 0,
  };
}

export function compararComMesAnterior(
  atuais: readonly LinhaComparativo[],
  anteriores: readonly LinhaComparativo[] | null,
): ComparativoAprovacao {
  const atual = porProfissional(atuais);
  const base: ComparativoAprovacao = {
    temAnterior: anteriores !== null,
    entraram: [],
    sairam: [],
    mudaram: [],
    semMudanca: 0,
    totalDiferencas: 0,
    totalAtual: atual.size,
    totalAnterior: 0,
    diasAtual: [...atual.values()].reduce((t, l) => t + dias(l), 0),
    diasAnterior: 0,
    horasAtual: [...atual.values()].reduce((t, l) => t + horas(l), 0),
    horasAnterior: 0,
  };
  if (anteriores === null) return base;

  const anterior = porProfissional(anteriores);
  base.totalAnterior = anterior.size;
  base.diasAnterior = [...anterior.values()].reduce((t, l) => t + dias(l), 0);
  base.horasAnterior = [...anterior.values()].reduce((t, l) => t + horas(l), 0);

  for (const [id, linha] of atual) {
    const antes = anterior.get(id);
    if (!antes) {
      base.entraram.push(
        profissional(id, linha.nome, linha.matricula ?? null, null, linha),
      );
    } else if (dias(linha) !== dias(antes) || horas(linha) !== horas(antes)) {
      base.mudaram.push(
        profissional(
          id,
          linha.nome || antes.nome,
          linha.matricula ?? antes.matricula ?? null,
          antes,
          linha,
        ),
      );
    } else {
      base.semMudanca += 1;
    }
  }
  for (const [id, linha] of anterior) {
    if (!atual.has(id)) {
      base.sairam.push(
        profissional(id, linha.nome, linha.matricula ?? null, linha, null),
      );
    }
  }
  base.entraram.sort(ordenar);
  base.sairam.sort(ordenar);
  // Quem mais mudou aparece primeiro: a diferença maior é a que o aprovador
  // precisa ver antes de decidir; empate desempata pelo nome.
  base.mudaram.sort((a, b) => {
    const magnitude = (p: ProfissionalComparativo) =>
      Math.abs(p.diasDelta ?? 0) + Math.abs(p.horasDelta ?? 0);
    return magnitude(b) - magnitude(a) || ordenar(a, b);
  });
  base.totalDiferencas =
    base.entraram.length + base.sairam.length + base.mudaram.length;
  return base;
}

/** Mês/ano da competência anterior (janeiro volta para dezembro do ano anterior). */
export function competenciaAnterior(mes: number, ano: number): { mes: number; ano: number } {
  return mes <= 1 ? { mes: 12, ano: ano - 1 } : { mes: mes - 1, ano };
}
