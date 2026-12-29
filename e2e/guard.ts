import { expect, test as base, type Route } from "@playwright/test";

export const READ_ONLY_RPC_ALLOWLIST = [
  "get_my_user_context",
  "get_my_permissions",
  "is_master",
  "get_dashboard_monthly_evolution",
] as const;

const allowedReadRpcs = new Set<string>(READ_ONLY_RPC_ALLOWLIST);
const apiRoots = ["/rest/v1", "/storage/v1", "/functions/v1", "/auth/v1", "/realtime/v1"] as const;

export type BlockedSupabaseRequest = {
  method: string;
  url: string;
  reason: string;
  rpcName?: string;
  realtime?: boolean;
};

export type SupabaseReadOnlyGuard = {
  /** Classifica uma RPC bloqueada conhecida como esperada no fluxo deste teste. */
  expectBlockedRpc(name: string, minimumCount?: number): void;
  blockedRpcCount(name: string, method?: string): number;
  expectBlockedRealtime(minimumCount?: number): void;
  blockedRealtimeCount(): number;
  blockedRequests(): readonly BlockedSupabaseRequest[];
};

type E2EFixtures = {
  supabaseReadOnlyGuard: SupabaseReadOnlyGuard;
};

function isApiPath(pathname: string): boolean {
  return apiRoots.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

function namespaceFor(pathname: string): (typeof apiRoots)[number] | undefined {
  return apiRoots.find((root) => pathname === root || pathname.startsWith(`${root}/`));
}

function rpcNameFor(url: URL): string | undefined {
  const match = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(url.pathname);
  if (!match) return undefined;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function safeBlockedUrl(url: URL, rpcName?: string): string {
  if (url.pathname === "/realtime/v1" || url.pathname === "/realtime/v1/") {
    return `${url.origin}/realtime/v1`;
  }

  if (url.pathname === "/realtime/v1/websocket") {
    return `${url.origin}/realtime/v1/websocket`;
  }

  if (url.pathname.startsWith("/realtime/v1/")) {
    return `${url.origin}/realtime/v1/[redacted]`;
  }

  if (url.pathname.startsWith("/rest/v1/rpc/") && rpcName) {
    return `${url.origin}/rest/v1/rpc/${rpcName}`;
  }

  if (url.pathname.startsWith("/rest/v1/")) {
    const segments = url.pathname.split("/");
    return `${url.origin}/${segments.slice(1, 4).join("/")}`;
  }

  if (url.pathname.startsWith("/storage/v1/object/")) {
    return `${url.origin}/storage/v1/object/[redacted]`;
  }

  if (url.pathname.startsWith("/functions/v1/")) {
    return `${url.origin}/functions/v1/[function]`;
  }

  if (url.pathname === "/auth/v1/token") return `${url.origin}/auth/v1/token`;
  if (url.pathname === "/auth/v1/user") return `${url.origin}/auth/v1/user`;
  if (url.pathname.startsWith("/auth/v1/")) return `${url.origin}/auth/v1/[redacted]`;

  return `${url.origin}${url.pathname}`;
}

function allowedRequest(route: Route, url: URL): { allowed: boolean; reason: string } {
  const request = route.request();
  const method = request.method().toUpperCase();
  const path = url.pathname;
  const namespace = namespaceFor(path);

  // CORS preflight carries no application payload; the actual request is checked separately.
  if (
    namespace &&
    method === "OPTIONS" &&
    !!request.headers()["access-control-request-method"]
  ) {
    return { allowed: true, reason: "CORS preflight" };
  }

  if (namespace === "/realtime/v1") {
    return { allowed: false, reason: `Supabase Realtime HTTP endpoint blocked: ${method}` };
  }

  if (namespace === "/rest/v1") {
    const rpcName = rpcNameFor(url);
    if (rpcName) {
      if (method === "POST" && allowedReadRpcs.has(rpcName)) {
        return { allowed: true, reason: `read-only RPC ${rpcName}` };
      }
      return {
        allowed: false,
        reason: `RPC method/name not allowed: ${method} ${rpcName}`,
      };
    }

    if (method === "GET" || method === "HEAD") return { allowed: true, reason: `${method} REST resource read` };
    return { allowed: false, reason: `REST method/path not allowed: ${method}` };
  }

  if (namespace === "/storage/v1" && method === "GET") {
    return { allowed: true, reason: "GET Storage read" };
  }

  // signInWithPassword() uses this exact Auth endpoint.
  if (
    namespace === "/auth/v1" &&
    method === "POST" &&
    path === "/auth/v1/token" &&
    url.searchParams.get("grant_type") === "password"
  ) {
    return { allowed: true, reason: "Supabase Auth password sign-in (explicit exception)" };
  }

  // The application's authenticated route guard calls supabase.auth.getUser().
  if (namespace === "/auth/v1" && method === "GET" && path === "/auth/v1/user") {
    return { allowed: true, reason: "Supabase Auth current-user read" };
  }

  return { allowed: false, reason: `Supabase endpoint/method not allowed: ${method}` };
}

export const test = base.extend<E2EFixtures>({
  supabaseReadOnlyGuard: [
    async ({ context }, use, testInfo) => {
      const blocked: BlockedSupabaseRequest[] = [];
      const expectedBlockedRpcMinimums = new Map<string, number>();
      let expectedBlockedRealtimeMinimum: number | undefined;

      const guard: SupabaseReadOnlyGuard = {
        expectBlockedRpc(name, minimumCount = 1) {
          expectedBlockedRpcMinimums.set(name, minimumCount);
        },
        blockedRpcCount(name, method) {
          return blocked.filter((call) => call.rpcName === name && (!method || call.method === method.toUpperCase())).length;
        },
        expectBlockedRealtime(minimumCount = 0) {
          expectedBlockedRealtimeMinimum = minimumCount;
        },
        blockedRealtimeCount() {
          return blocked.filter((call) => call.realtime === true).length;
        },
        blockedRequests() {
          return blocked.map((call) => ({ ...call }));
        },
      };

      // Registra e encerra WebSockets Realtime localmente, antes de qualquer conexão externa.
      await context.routeWebSocket(/\/realtime\/v1(\/|$)/, async (webSocketRoute) => {
        const url = new URL(webSocketRoute.url());
        blocked.push({
          method: "WS",
          url: safeBlockedUrl(url),
          reason: "Supabase Realtime WebSocket bloqueado localmente antes da conexão com o servidor",
          realtime: true,
        });
        await webSocketRoute.close({ code: 1008, reason: "E2E_READ_ONLY_BLOCKED" });
      });

      // Context-level routing covers every page opened by the test, not only its first page.
      await context.route("**/*", async (route) => {
        let url: URL;
        try {
          url = new URL(route.request().url());
        } catch {
          await route.continue();
          return;
        }

        if (!isApiPath(url.pathname)) {
          await route.continue();
          return;
        }

        const decision = allowedRequest(route, url);
        if (decision.allowed) {
          await route.continue();
          return;
        }

        const rpcName = rpcNameFor(url);
        blocked.push({
          method: route.request().method().toUpperCase(),
          url: safeBlockedUrl(url, rpcName),
          reason: decision.reason,
          ...(rpcName ? { rpcName } : {}),
          ...(namespaceFor(url.pathname) === "/realtime/v1" ? { realtime: true } : {}),
        });

        const origin = route.request().headers().origin;
        const headers: Record<string, string> = {
          "content-type": "application/json",
          "cache-control": "no-store",
        };
        if (origin) {
          headers["access-control-allow-origin"] = origin;
          headers["access-control-allow-credentials"] = "true";
          headers.vary = "Origin";
        }

        await route.fulfill({
          status: 403,
          headers,
          body: JSON.stringify({
            code: "E2E_READ_ONLY_BLOCKED",
            message: "Chamada Supabase bloqueada pelo guard E2E somente leitura.",
          }),
        });
      });

      await use(guard);

      const expectedNames = new Set(expectedBlockedRpcMinimums.keys());
      const realtimeExpectationDeclared = expectedBlockedRealtimeMinimum !== undefined;
      const actualBlockedRealtime = guard.blockedRealtimeCount();
      const unexpected = blocked.filter((call) => {
        if (call.realtime) return !realtimeExpectationDeclared;
        return !call.rpcName || !expectedNames.has(call.rpcName) || call.method !== "POST";
      });
      const missingExpectedRealtime =
        expectedBlockedRealtimeMinimum !== undefined && actualBlockedRealtime < expectedBlockedRealtimeMinimum
          ? { minimum: expectedBlockedRealtimeMinimum, actual: actualBlockedRealtime }
          : null;
      const missingExpected = [...expectedBlockedRpcMinimums.entries()]
        .filter(([name, minimum]) => guard.blockedRpcCount(name) < minimum)
        .map(([name, minimum]) => ({ name, minimum, actual: guard.blockedRpcCount(name) }));

      const report = {
        policy: "Supabase read-only network guard",
        allowedReadRpcs: READ_ONLY_RPC_ALLOWLIST,
        expectedBlockedRealtimeMinimum: expectedBlockedRealtimeMinimum ?? null,
        blockedRequests: blocked.map((call) => ({
          ...call,
          expectedForThisTest: call.realtime
            ? realtimeExpectationDeclared
            : !!call.rpcName && expectedNames.has(call.rpcName),
        })),
        unexpectedBlockedRequests: unexpected,
        missingExpectedBlockedRpcs: missingExpected,
        missingExpectedBlockedRealtime: missingExpectedRealtime,
      };

      await testInfo.attach("supabase-read-only-guard.json", {
        body: Buffer.from(JSON.stringify(report, null, 2), "utf8"),
        contentType: "application/json",
      }).catch(() => undefined);

      const failureMessages: string[] = [];
      if (unexpected.length) {
        failureMessages.push(
          "Chamadas Supabase bloqueadas não previstas:\n" +
          unexpected.map((call) => `- ${call.method} ${call.url}`).join("\n"),
        );
      }
      if (missingExpected.length) {
        failureMessages.push(
          "RPCs que deveriam ter sido bloqueadas não foram observadas:\n" +
          missingExpected.map((item) => `- ${item.name}: mínimo ${item.minimum}, observado ${item.actual}`).join("\n"),
        );
      }

      if (missingExpectedRealtime) {
        failureMessages.push(
          `Chamadas Realtime bloqueadas abaixo do mínimo esperado: mínimo ${missingExpectedRealtime.minimum}, observado ${missingExpectedRealtime.actual}`,
        );
      }

      if (failureMessages.length) {
        throw new Error(failureMessages.join("\n\n"));
      }
    },
    { auto: true },
  ],
});

export { expect };
