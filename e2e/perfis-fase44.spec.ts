import { credentialsForProfile, loginAs, type E2EProfile } from "./auth";
import { expect, test } from "./guard";

/**
 * Fase 44 — GESTOR / CONSULTA / ADMINISTRATIVO (somente leitura).
 * Contas de teste vinculadas a exatamente 1 unidade, sem acesso global.
 * Credenciais somente por ambiente: E2E_<PERFIL>_EMAIL / _PASSWORD.
 * Exportação: confere presença do botão, NÃO baixa arquivo (evita PII em artefato).
 */
type Destino = { path: string; heading: string };

const COMUNS: Destino[] = [
  { path: "/competencias", heading: "Meses da folha (competências)" },
  { path: "/frequencias", heading: "Gestão de Frequências" },
  { path: "/profissionais", heading: "Profissionais" },
  { path: "/unidades", heading: "Unidades" },
  { path: "/relatorios", heading: "Relatórios (Unidade)" },
];

const CASOS: Array<{
  perfil: E2EProfile;
  permitidas: Destino[];
  restritas: Array<{ path: string; texto: string }>;
}> = [
  {
    perfil: "GESTOR",
    permitidas: [
      ...COMUNS,
      { path: "/aprovacoes", heading: "Central de Aprovações" },
      { path: "/configuracao", heading: "Configuração Municipal" },
      { path: "/auditoria", heading: "Histórico de alterações (auditoria)" },
    ],
    restritas: [], // GESTOR tem auditoria/usuario/config visualizar+gerenciar; sem rota restrita conhecida
  },
  {
    perfil: "CONSULTA",
    permitidas: COMUNS,
    restritas: [
      { path: "/aprovacoes", texto: "Acesso negado" },
      { path: "/relatorios-piso", texto: "Acesso negado" },
      { path: "/auditoria", texto: "Acesso negado" },
    ],
  },
  {
    perfil: "ADMINISTRATIVO",
    permitidas: COMUNS,
    restritas: [
      { path: "/aprovacoes", texto: "Acesso negado" },
      { path: "/configuracao", texto: "Acesso restrito" },
      { path: "/relatorios-piso", texto: "Acesso negado" },
      { path: "/auditoria", texto: "Acesso negado" },
    ],
  },
];

for (const caso of CASOS) {
  test(`navegação e restrições do perfil ${caso.perfil} (Fase 44)`, async ({
    page,
    supabaseReadOnlyGuard,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.stack ?? e.message));

    const credentials = credentialsForProfile(caso.perfil);
    supabaseReadOnlyGuard.expectBlockedRealtime(0);
    supabaseReadOnlyGuard.expectBlockedRpc("log_client_action", 1);
    supabaseReadOnlyGuard.expectBlockedRpc("track_uso", 1);
    supabaseReadOnlyGuard.expectBlockedRpc("get_dashboard_summary", 0);
    supabaseReadOnlyGuard.expectBlockedRpc("compliance_riscos", 0);

    await loginAs(page, credentials);

    for (const d of caso.permitidas) {
      await page.goto(d.path, { waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("heading", { name: d.heading, exact: true }),
      ).toBeVisible();
    }

    // Escopo: unidade vinculada deve aparecer em /unidades
    await page.goto("/unidades", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(/ALMOXARIFADO CENTRAL DE MEDICAMENTOS/i).first(),
    ).toBeVisible();

    // URL direta em telas restritas
    for (const r of caso.restritas) {
      await page.goto(r.path, { waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("heading", { name: r.texto, exact: true }),
      ).toBeVisible();
    }

    // Exportação: botão presente em Relatórios, sem disparar download
    await page.goto("/relatorios", { waitUntil: "domcontentloaded" });
    const exportBtn = page
      .getByRole("button", { name: /exportar|excel|pdf|baixar/i })
      .first();
    await expect(exportBtn).toBeVisible();

    // Fase 7: modelos salvos por usuário (só presença; não salva nem gera arquivo)
    await expect(page.getByRole("heading", { name: "Meus modelos", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /salvar modelo/i })).toBeVisible();

    expect(
      pageErrors,
      `pageerror inesperados no perfil ${caso.perfil}:\n${pageErrors.join("\n")}`,
    ).toEqual([]);
  });
}
