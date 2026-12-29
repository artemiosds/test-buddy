import { expect, test } from "./guard";

test("bloqueia HTTP e WebSocket Realtime localmente e sanitiza o relatório", async ({
  page,
  supabaseReadOnlyGuard,
}) => {
  supabaseReadOnlyGuard.expectBlockedRealtime(2);

  // O host .invalid é fictício; a página inicial é atendida localmente pelo próprio Playwright.
  await page.route("https://realtime-guard.invalid/", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body>guard realtime</body></html>",
    });
  });
  await page.goto("https://realtime-guard.invalid/");

  const result = await page.evaluate(async () => {
    const response = await fetch("/realtime/v1/health?apikey=segredo-teste");
    const body = (await response.json()) as { code?: string };

    const websocket = await new Promise<{ code: number; reason: string }>((resolve, reject) => {
      const socket = new WebSocket(
        "wss://realtime-guard.invalid/realtime/v1/websocket?apikey=segredo-teste",
      );
      const timeout = window.setTimeout(() => {
        socket.close();
        reject(new Error("O WebSocket Realtime não foi fechado pelo guard."));
      }, 10_000);

      socket.addEventListener(
        "close",
        (event) => {
          window.clearTimeout(timeout);
          resolve({ code: event.code, reason: event.reason });
        },
        { once: true },
      );
    });

    return {
      http: { status: response.status, code: body.code },
      websocket,
    };
  });

  expect(result.http.status).toBe(403);
  expect(result.http.code).toBe("E2E_READ_ONLY_BLOCKED");
  expect(result.websocket).toEqual({
    code: 1008,
    reason: "E2E_READ_ONLY_BLOCKED",
  });

  expect(supabaseReadOnlyGuard.blockedRealtimeCount()).toBe(2);
  const realtimeRecords = supabaseReadOnlyGuard
    .blockedRequests()
    .filter((call) => call.realtime === true);

  expect(realtimeRecords).toHaveLength(2);
  expect(realtimeRecords.map((call) => call.method)).toEqual(expect.arrayContaining(["GET", "WS"]));

  // blockedRequests() é a mesma coleção usada no relatório anexado pelo fixture no teardown.
  const sanitizedReportEntries = JSON.stringify(realtimeRecords);
  expect(sanitizedReportEntries).not.toContain("segredo-teste");
  expect(sanitizedReportEntries).not.toContain("?");
  expect(sanitizedReportEntries).toContain(
    "https://realtime-guard.invalid/realtime/v1/[redacted]",
  );
  expect(sanitizedReportEntries).toContain(
    "wss://realtime-guard.invalid/realtime/v1/websocket",
  );
});
