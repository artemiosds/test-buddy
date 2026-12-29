import { credentialsForProfile, loginAs } from "./auth";
import { expect, test } from "./guard";

test("login MASTER abre a Central de Comando sem gravar auditoria ou telemetria da aplicação", async ({
  page,
  supabaseReadOnlyGuard,
}) => {
  const credentials = credentialsForProfile("MASTER");

  // A quantidade de canais Realtime depende do timing da inicialização da sessão.
  supabaseReadOnlyGuard.expectBlockedRealtime(0);

  // Essas RPCs são deliberadamente bloqueadas antes de alcançar o Supabase.
  supabaseReadOnlyGuard.expectBlockedRpc("log_client_action", 1);
  supabaseReadOnlyGuard.expectBlockedRpc("track_uso", 1);

  // Leitura de dashboard não incluída na allowlist explícita: continua bloqueada.
  supabaseReadOnlyGuard.expectBlockedRpc("get_dashboard_summary", 0);

  await loginAs(page, credentials);

  await expect(
    page.getByRole("heading", { name: "Central de Comando", exact: true }),
  ).toBeVisible();

  await expect.poll(
    () => supabaseReadOnlyGuard.blockedRpcCount("log_client_action", "POST"),
    { timeout: 15_000 },
  ).toBe(1);

  await expect.poll(
    () => supabaseReadOnlyGuard.blockedRpcCount("track_uso", "POST"),
    { timeout: 15_000 },
  ).toBeGreaterThan(0);
});
