/** Dia da unidade (Oriximiná/PA) — independe do fuso do servidor/Vercel. */
export function dataCivilOriximina(agora: Date): { data: string; mes: number; dia: number } {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santarem", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(agora);
  const valor = (tipo: string) => partes.find(p => p.type === tipo)?.value ?? "";
  const ano = valor("year");
  const mes = valor("month");
  const dia = valor("day");
  return { data: `${ano}-${mes}-${dia}`, mes: Number(mes), dia: Number(dia) };
}

/** Nunca enviar múltiplos e-mails do mesmo aniversário no mesmo dia. */
export function eventoAniversario(profissionalId: string, dataCivil: string) {
  return `aniversario_profissional:${profissionalId}:${dataCivil}`;
}

export function aniversarioNaData(dataNascimento: string | null, dia: number, mes: number): boolean {
  if (!dataNascimento) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento);
  return Boolean(match && Number(match[2]) === mes && Number(match[3]) === dia);
}
