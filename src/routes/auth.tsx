import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import { auditClient, AUDIT_ACOES } from "@/lib/audit-client";
import { useServerFn } from "@tanstack/react-start";
import { consumeBackupCodeAndUnenroll, countBackupCodes } from "@/lib/mfa-backup-codes.functions";
import { telaInicialDoPerfil, type DestinoInicial } from "@/lib/tela-inicial-perfil";

/**
 * Destino pós-login: a tarefa principal do perfil (tela inicial por perfil),
 * respeitando as permissões concedidas. Qualquer falha na consulta volta
 * para o Início — o login nunca fica preso por causa do redirecionamento,
 * e nenhuma tela permitida é retirada do menu.
 */
async function destinoPosLogin(perfilCodigo?: string | null, isMaster?: boolean): Promise<DestinoInicial> {
  try {
    let perfil = perfilCodigo ?? null;
    let master = isMaster === true;
    if (!perfil) {
      const { data: ctx } = await supabase.rpc("get_my_user_context");
      perfil = (ctx as any)?.perfil_codigo ?? null;
      master = master || (ctx as any)?.is_master === true;
    }
    const { data: userData } = await supabase.auth.getUser();
    const jwtPerms = userData.user?.app_metadata?.permissions;
    let permissoes: string[] = Array.isArray(jwtPerms) ? jwtPerms : [];
    if (!Array.isArray(jwtPerms)) {
      const { data } = await supabase.rpc("get_my_permissions");
      permissoes = Array.isArray(data) ? (data as string[]) : [];
    }
    return telaInicialDoPerfil(perfil, permissoes, master).destino;
  } catch {
    return "/";
  }
}

export const Route = createFileRoute("/auth")({
  // Renderizada apenas no cliente: evita hydration mismatch quando o
  // guard de /_authenticated (ssr: false) redireciona para /auth no cliente.
  ssr: false,
  beforeLoad: async () => {
    // Apenas redireciona se tivermos certeza da sessão, 
    // mas evitamos lógica complexa de redirecionamento aqui que dependa de window/localStorage
    // para não quebrar o SSR.
  },
  head: () => ({
    meta: [
      { title: "Entrar — GESTÃO SAÚDE ORIXIMINÁ - SMS" },
      {
        name: "description",
        content: "Acesso ao sistema municipal de frequência e folha de pagamento",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nome, setNome] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [mfa, setMfa] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [backupAvailable, setBackupAvailable] = useState<number | null>(null);
  const challengeStartedRef = useRef(false);
  const countBackupFn = useServerFn(countBackupCodes);
  const consumeBackupFn = useServerFn(consumeBackupCodeAndUnenroll);

  // Mensagem de acesso bloqueado (redirecionado pela guarda de rota)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("bloqueado") === "1") {
      const msg = "Acesso bloqueado. Entre em contato com a administração.";
      setError(msg);
      toast.error(msg);
      window.history.replaceState({}, "", "/auth");
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const isSSR = typeof window === "undefined";
    if (isSSR) return;

    const redirectIfAuthenticated = () => {
      void (async () => {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          if (!mounted || !sessionData.session) return;
          
          const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          const { data: ctx } = await supabase.rpc("get_my_user_context");
          const userCtx = ctx as any;

          // Conta bloqueada/inativa/removida: nunca entra no sistema
          const statusUsuario = String(userCtx?.status ?? "").toLowerCase();
          if (!userCtx || ["bloqueado", "inativo", "suspenso"].includes(statusUsuario)) {
            await supabase.auth.signOut();
            if (!mounted) return;
            const msg = "Acesso bloqueado. Entre em contato com a administração.";
            setError(msg);
            toast.error(msg);
            return;
          }

          const force2FA = userCtx?.perfil_admin_2fa_required === true || userCtx?.perfil_codigo === "ADMIN_SMS";
          
          
          console.log("STATUS GUARDA DE ROTA (AUTH):", { aal, force2FA, perfil: userCtx?.perfil_codigo });

          if (!mounted) return;

          if (aal?.nextLevel === "aal2" && aal.currentLevel === "aal1") {
            if (force2FA) {
              void auditClient.action(AUDIT_ACOES.MFA_CHALLENGE_INICIADO, {
                contexto: { origem: "sessao_pendente" },
              });
              await startMfaChallenge();
              return;
            }
          }
          navigate({
            to: await destinoPosLogin(userCtx?.perfil_codigo, userCtx?.is_master === true),
            replace: true,
          });

        } catch (err) {
          logger.error("auth.redirect_check_failed", { error: err });
        }
      })();
    };

    redirectIfAuthenticated();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        redirectIfAuthenticated();
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [navigate]);

  async function startMfaChallenge() {
    if (challengeStartedRef.current) return;
    challengeStartedRef.current = true;
    try {
      const { data: factorsData, error: fErr } = await supabase.auth.mfa.listFactors();
      if (fErr) throw fErr;
      const factor = factorsData.totp.find((f) => f.status === "verified");
      if (!factor) throw new Error("Nenhum fator MFA encontrado. Contate o administrador.");
      const { data: ch, error: cErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (cErr) throw cErr;
      setMfa({ factorId: factor.id, challengeId: ch.id });
      try {
        const { count } = await countBackupFn();
        setBackupAvailable(count);
      } catch (err) {
        logger.warn("auth.count_backup_failed", { error: err });
        setBackupAvailable(0);
      }
    } catch (err) {
      challengeStartedRef.current = false;
      throw err;
    }
  }

  async function verifyMfa() {
    if (!mfa) return;
    setLoading(true);
    setError(null);
    try {
      const { error } = await supabase.auth.mfa.verify({
        factorId: mfa.factorId,
        challengeId: mfa.challengeId,
        code: mfaCode,
      });
      if (error) throw error;
      void auditClient.login(AUDIT_ACOES.MFA_VERIFICADO);
      navigate({ to: await destinoPosLogin() });
    } catch (err) {
      void auditClient.action(AUDIT_ACOES.MFA_FALHA, {
        contexto: { message: err instanceof Error ? err.message : "erro" },
      });
      setError(err instanceof Error ? err.message : "Código inválido");
    } finally {
      setLoading(false);
    }
  }

  async function verifyRecoveryCode() {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await consumeBackupFn({ data: { code: recoveryCode } });
      if (!res.ok) {
        void auditClient.action(AUDIT_ACOES.MFA_FALHA, {
          contexto: { origem: "recovery_code" },
        });
        throw new Error("Código de recuperação inválido ou já utilizado.");
      }
      void auditClient.login(AUDIT_ACOES.MFA_REMOVIDO, {
        contexto: { origem: "recovery_code", removidos: res.removed },
      });
      setInfo("Fator MFA removido. Você será redirecionado para configurar um novo.");
      setMfa(null);
      setRecoveryMode(false);
      setRecoveryCode("");
      setMfaCode("");
      setTimeout(() => { void destinoPosLogin().then((to) => navigate({ to })); }, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível validar o código");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
            data: { nome_completo: nome },
          },
        });
        if (error) throw error;
        setInfo(
          "Solicitação criada. Aguarde o usuário MASTER ativar seu acesso, definir perfil e permissões.",
        );
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined,
        });
        if (error) throw error;
        setInfo("Se este e-mail estiver cadastrado, enviaremos um link para redefinir a senha.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          void auditClient.action(AUDIT_ACOES.LOGIN_FALHA, {
            contexto: { email, message: error.message },
          });
          throw error;
        }
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.nextLevel === "aal2" && aal.currentLevel === "aal1") {
          // Buscamos o contexto para decidir se exigimos o 2FA agora
          const { data: ctx } = await supabase.rpc("get_my_user_context");
          const userCtx = ctx as any;
          const force2FA = userCtx?.perfil_admin_2fa_required === true;
          console.log("VERIFICAÇÃO 2FA:", { perfil: userCtx?.perfil_codigo, flagBanco: userCtx?.perfil_admin_2fa_required });

          if (force2FA) {
            void auditClient.action(AUDIT_ACOES.MFA_CHALLENGE_INICIADO);
            await startMfaChallenge();
          } else {
            void auditClient.login(AUDIT_ACOES.LOGIN_SUCESSO);
            navigate({
              to: await destinoPosLogin(userCtx?.perfil_codigo, userCtx?.is_master === true),
            });
          }
        } else {
          void auditClient.login(AUDIT_ACOES.LOGIN_SUCESSO);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao autenticar");
    } finally {
      setLoading(false);
    }
  }

  // Renderiza somente após hidratação completa: quando o usuário chega aqui
  // via redirecionamento no cliente, o HTML do servidor não contém esta tela.
  if (!hydrated) return null;

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/30 px-4">
      <div className="w-full max-w-md rounded-lg border bg-card p-8 shadow-sm">
        <div className="mb-6 text-center">
          <img
            src="/icon-512.png"
            alt="Secretaria Municipal de Saúde de Oriximiná"
            className="mx-auto mb-4 h-32 w-auto object-contain"
          />
          <h1 className="text-2xl font-semibold text-foreground">GESTÃO SAÚDE ORIXIMINÁ - SMS</h1>
          <p className="mt-1 text-sm text-muted-foreground">Secretaria Municipal de Saúde</p>
        </div>

        {mfa ? (
          <div className="space-y-4">
            {recoveryMode ? (
              <>
                <div>
                  <h2 className="text-lg font-medium">Código de recuperação</h2>
                  <p className="text-sm text-muted-foreground">
                    Informe um dos códigos de backup gerados quando você configurou o 2FA. O código
                    será invalidado após o uso e seu fator atual será removido para permitir uma
                    nova configuração.
                  </p>
                </div>
                <input
                  autoFocus
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder="AAAA-BBBB-CC"
                  maxLength={12}
                  spellCheck={false}
                  autoComplete="one-time-code"
                  className="w-full rounded-md border bg-background px-3 py-2 text-center font-mono text-lg tracking-[0.25em] uppercase"
                />
                {error && (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                )}
                {info && (
                  <p className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">{info}</p>
                )}
                <button
                  onClick={verifyRecoveryCode}
                  disabled={loading || recoveryCode.replace(/-/g, "").length < 8}
                  className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {loading ? "Validando..." : "Usar código de recuperação"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(false);
                    setRecoveryCode("");
                    setError(null);
                    setInfo(null);
                  }}
                  className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
                >
                  Voltar para o código do aplicativo
                </button>
              </>
            ) : (
              <>
                <div>
                  <h2 className="text-lg font-medium">Verificação em duas etapas</h2>
                  <p className="text-sm text-muted-foreground">
                    Digite o código de 6 dígitos do seu aplicativo autenticador.
                  </p>
                </div>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-md border bg-background px-3 py-2 text-center text-lg tracking-[0.5em]"
                />
                {error && (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                )}
                <button
                  onClick={verifyMfa}
                  disabled={loading || mfaCode.length !== 6}
                  className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {loading ? "Verificando..." : "Entrar"}
                </button>
                {backupAvailable !== null && backupAvailable > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryMode(true);
                      setError(null);
                      setInfo(null);
                    }}
                    className="w-full text-center text-xs text-primary hover:underline"
                  >
                    Não tenho o aplicativo — usar código de recuperação ({backupAvailable}{" "}
                    disponíveis)
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    challengeStartedRef.current = false;
                    setMfa(null);
                    setMfaCode("");
                    setBackupAvailable(null);
                  }}
                  className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancelar
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="mb-6 flex rounded-md border p-1 text-sm">
              <button
                type="button"
                onClick={() => setMode("signin")}
                className={`flex-1 rounded px-3 py-1.5 transition ${mode === "signin" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`flex-1 rounded px-3 py-1.5 transition ${mode === "signup" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                Solicitar acesso
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div>
                  <label className="mb-1 block text-sm font-medium">Nome completo</label>
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-sm font-medium">E-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>
              {mode !== "forgot" && (
                <div>
                  <label className="mb-1 block text-sm font-medium">Senha</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-md border bg-background px-3 py-2 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setError(null);
                        setInfo(null);
                      }}
                      className="mt-2 text-xs text-primary hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
              )}

              {error && (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
              {info && (
                <p className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">{info}</p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
              >
                {loading
                  ? "Aguarde..."
                  : mode === "signin"
                    ? "Entrar"
                    : mode === "signup"
                      ? "Solicitar acesso"
                      : "Enviar link de recuperação"}
              </button>

              {mode === "forgot" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setInfo(null);
                  }}
                  className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
                >
                  Voltar para o login
                </button>
              )}
            </form>

            {mode === "signup" && (
              <p className="mt-4 text-center text-xs text-muted-foreground">
                Este cadastro não libera perfil, status ou permissões; somente o usuário MASTER faz
                essa liberação.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
