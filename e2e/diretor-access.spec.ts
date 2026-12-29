import { credentialsForProfile, loginAs } from "./auth";
import { expect, test } from "./guard";

test("navegação e restrições de acesso do perfil DIRETOR (Fase 44)", async ({
  page,
  supabaseReadOnlyGuard,
}) => {
  const pageErrors: string[] = [];
  const auditLogReadBodies: unknown[] = [];
  const auditLogReadErrors: string[] = [];
  const auditLogResponseTasks: Promise<void>[] = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.stack ?? error.message);
  });

  // Qualquer SELECT de audit_log observado deve devolver exclusivamente uma lista vazia.
  page.on("response", (response) => {
    if (response.request().method().toUpperCase() !== "GET") return;

    let pathname: string;
    try {
      pathname = new URL(response.url()).pathname.replace(/\/+$/, "");
    } catch {
      return;
    }

    if (pathname !== "/rest/v1/audit_log") return;

    auditLogResponseTasks.push(
      (async () => {
        try {
          auditLogReadBodies.push(await response.json());
        } catch (error) {
          auditLogReadErrors.push(
            error instanceof Error ? error.message : String(error),
          );
        }
      })(),
    );
  });

  const credentials = credentialsForProfile("DIRETOR");

  supabaseReadOnlyGuard.expectBlockedRealtime(0);
  supabaseReadOnlyGuard.expectBlockedRpc("log_client_action", 1);
  supabaseReadOnlyGuard.expectBlockedRpc("track_uso", 1);
  supabaseReadOnlyGuard.expectBlockedRpc("get_dashboard_summary", 0);

  await loginAs(page, credentials);

  const allowedDestinations = [
    { path: "/competencias", heading: "Meses da folha (competências)" },
    { path: "/frequencias", heading: "Gestão de Frequências" },
    { path: "/profissionais", heading: "Profissionais" },
    { path: "/unidades", heading: "Unidades" },
  ] as const;

  for (const destination of allowedDestinations) {
    await page.goto(destination.path, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: destination.heading, exact: true }),
    ).toBeVisible();
  }

  await page.goto("/aprovacoes", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Acesso negado", exact: true }),
  ).toBeVisible();

  await page.goto("/configuracao", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Acesso restrito", exact: true }),
  ).toBeVisible();

  await page.goto("/usuarios", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByText("Acesso administrativo restrito", { exact: true }),
  ).toBeVisible();

  await page.goto("/auditoria", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /auditoria/i })).toHaveCount(0);

  // Aguarda a estabilização das requisições de leitura, sem depender de que audit_log seja chamado.
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await Promise.all(auditLogResponseTasks);

  expect(
    auditLogReadErrors,
    "Não foi possível validar o corpo de uma leitura de rest/v1/audit_log.",
  ).toEqual([]);

  for (const body of auditLogReadBodies) {
    expect(
      Array.isArray(body),
      "Toda leitura de rest/v1/audit_log deve retornar uma lista.",
    ).toBe(true);
    expect(body, "O perfil DIRETOR não deve receber registros de audit_log.").toEqual([]);
  }

  expect(
    pageErrors,
    `Foram detectados pageerror inesperados no perfil DIRETOR:\n${pageErrors.join("\n")}`,
  ).toEqual([]);
});
