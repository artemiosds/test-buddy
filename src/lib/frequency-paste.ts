export type PasteChange = { rowId: string; field: string; before: string | number; value: string | number };
export type PastePlan = { context: string; changes: PasteChange[]; skipped: number };

/** Preview and apply use the same eligibility predicate. Never include statuses or IDs in columns. */
export function planFrequencyPaste(options: {
  context: string; rowId: string; field: string; matrix: string[][]; rowIds: string[]; fields: string[];
  rows: Record<string, Record<string, unknown>>; editable: (id: string) => boolean; normalize: (value: string) => number;
}): PastePlan {
  const plan: PastePlan = { context: options.context, changes: [], skipped: 0 };
  const startRow = options.rowIds.indexOf(options.rowId), startField = options.fields.indexOf(options.field);
  if (startRow < 0 || startField < 0) return plan;
  for (let r = 0; r < options.matrix.length; r++) for (let c = 0; c < options.matrix[r].length; c++) {
    const rowId = options.rowIds[startRow + r], field = options.fields[startField + c];
    if (!rowId || !field || !options.editable(rowId)) { plan.skipped++; continue; }
    const before = options.rows[rowId]?.[field];
    if (typeof before !== "string" && typeof before !== "number") { plan.skipped++; continue; }
    const raw = String(options.matrix[r][c] ?? "").trim();
    const value = /^-?\d+([.,]\d+)?$/.test(raw) ? options.normalize(raw) : raw;
    if (String(before) !== String(value)) plan.changes.push({ rowId, field, before, value });
  }
  return plan;
}

export function applyFrequencyPaste<T extends { _dirty?: boolean }>(plan: PastePlan, context: string,
  rows: Record<string, T>, editable: (id: string) => boolean) {
  if (context !== plan.context) throw new Error("A competência, unidade ou seleção de setores mudou. Refaça a colagem.");
  if (plan.changes.some(change => !rows[change.rowId] || !editable(change.rowId) ||
    String((rows[change.rowId] as Record<string, unknown>)[change.field]) !== String(change.before)))
    throw new Error("Há valores ou permissões alterados desde a prévia. Refaça a colagem para conferir os dados atuais.");
  const next = { ...rows };
  for (const change of plan.changes) next[change.rowId] = { ...next[change.rowId], [change.field]: change.value, _dirty: true };
  return next;
}
