// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpResponse, http } from "msw";
import { act, cleanup, waitFor } from "@testing-library/react";
import type { User } from "@supabase/supabase-js";
import { server } from "@/test/msw-server";
import { renderHookWithQuery } from "@/test/render";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "./use-permissions";
import { BASE } from "@/test/msw-handlers";

const RPC = `${BASE}/rpc/get_my_permissions`;
const user = (id = "u1", permissions: string[] | null = null): User => ({
  id, app_metadata: { permissions }, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01T00:00:00Z",
});
function authenticate(value: User | null = user()) {
  return vi.spyOn(supabase.auth, "getUser").mockResolvedValue({ data: { user: value }, error: null } as Awaited<ReturnType<typeof supabase.auth.getUser>>);
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("usePermissions", () => {
  it("mapeia RPC em Set e has()/hasAny() funcionam", async () => {
    authenticate();
    server.use(http.post(RPC, () => HttpResponse.json(["frequencia.aprovar", "frequencia.rejeitar"])));
    const { result } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.codes.size).toBe(2);
    expect(result.current.has("frequencia.aprovar")).toBe(true);
    expect(result.current.hasAny(["x", "frequencia.rejeitar"])).toBe(true);
  });

  it("usuário com permissões no app_metadata (JWT) funciona diretamente", async () => {
    authenticate(user("u1", ["perfil.visualizar", "unidade.editar"]));
    const rpc = vi.fn();
    server.use(http.post(RPC, () => { rpc(); return HttpResponse.json([]); }));
    const { result } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.codes.size).toBe(2);
    expect(result.current.has("perfil.visualizar")).toBe(true);
    expect(result.current.has("unidade.editar")).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("usuário sem permissões => Set vazio, has()=false", async () => {
    authenticate();
    server.use(http.post(RPC, () => HttpResponse.json([])));
    const { result } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.codes.size).toBe(0);
    expect(result.current.has("qualquer.coisa")).toBe(false);
  });

  it("erro do fallback aparece como erro e não como sucesso com lista vazia", async () => {
    authenticate();
    server.use(http.post(RPC, () => HttpResponse.json({ message: "error" }, { status: 500 })));
    const { result } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isSuccess).toBe(false);
    expect(result.current.error).toBeTruthy();
    expect(result.current.has("frequencia.aprovar")).toBe(false);
  });

  it("JWT com lista vazia é definitivo e não tenta conceder acesso por fallback", async () => {
    authenticate(user("u1", []));
    const rpc = vi.fn();
    server.use(http.post(RPC, () => { rpc(); return HttpResponse.json(["frequencia.aprovar"]); }));
    const { result } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.has("frequencia.aprovar")).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("não reutiliza permissões do fallback de outro usuário na mesma sessão da aplicação", async () => {
    authenticate();
    let resolveSecond!: () => void;
    let calls = 0;
    server.use(http.post(RPC, async () => {
      calls++;
      if (calls === 1) return HttpResponse.json(["frequencia.aprovar"]);
      await new Promise<void>(resolve => { resolveSecond = resolve; });
      return HttpResponse.json([]);
    }));
    const { result, client } = renderHookWithQuery(() => usePermissions());
    await waitFor(() => expect(result.current.has("frequencia.aprovar")).toBe(true));
    act(() => { client.setQueryData(["supabase-user"], user("u2")); });
    await waitFor(() => expect(calls).toBe(2));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.has("frequencia.aprovar")).toBe(false);
    resolveSecond();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.codes.size).toBe(0);
  });

  it("sem usuário validado não consulta nem reutiliza o fallback", async () => {
    authenticate(null);
    const rpc = vi.fn();
    server.use(http.post(RPC, () => { rpc(); return HttpResponse.json(["frequencia.aprovar"]); }));
    const { result, client } = renderHookWithQuery(() => usePermissions());
    act(() => { client.setQueryData(["my-permissions-fallback", undefined], ["frequencia.aprovar"]); });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.has("frequencia.aprovar")).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
