import { credentialsForProfile, loginAs } from "./auth";
import { expect, test } from "./guard";

test("navegação somente leitura das telas do perfil MASTER (Fase 44)", async ({
  page,
  supabaseReadOnlyGuard,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.stack ?? error.message);
  });

  const credentials = credentialsForProfile("MASTER");

  supabaseReadOnlyGuard.expectBlockedRealtime(0);
  supabaseReadOnlyGuard.expectBlockedRpc("log_client_action", 1);
  supabaseReadOnlyGuard.expectBlockedRpc("track_uso", 1);
  supabaseReadOnlyGuard.expectBlockedRpc("get_dashboard_summary", 0);
  supabaseReadOnlyGuard.expectBlockedRpc("compliance_riscos", 0);

  await loginAs(page, credentials);

  const destinations = [
    { path: "/competencias", heading: "Meses da folha (competências)" },
    { path: "/frequencias", heading: "Gestão de Frequências" },
    { path: "/aprovacoes", heading: "Central de Aprovações" },
    { path: "/profissionais", heading: "Profissionais" },
    { path: "/unidades", heading: "Unidades" },
    { path: "/relatorios", heading: "Relatórios (Secretaria)" },
    { path: "/configuracao", heading: "Configuração Municipal" },
  ] as const;

  for (const destination of destinations) {
    await page.goto(destination.path, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: destination.heading, exact: true }),
    ).toBeVisible();
  }

  expect(
    pageErrors,
    `Foram detectados pageerror inesperados no perfil MASTER:\n${pageErrors.join("\n")}`,
  ).toEqual([]);
});
