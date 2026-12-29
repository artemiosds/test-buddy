import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode, useMemo } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { installBrowserErrorHandlers, logger } from "../lib/logger";
import { ehErroChunkDesatualizado, registerServiceWorker } from "../lib/pwa";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfirmProvider } from "@/components/shared/ConfirmDialog";
import { NetworkBanner } from "@/components/shared/NetworkBanner";
import { TermoAceiteProvider } from "@/components/documentos/termo-aceite-provider";
import { PdfPosicaoProvider } from "@/components/pdf/PdfPosicaoProvider";
import { createAuthRefreshDecision } from "@/lib/auth-refresh";

import { AvisoModal } from "@/components/mural/AvisoModal";

function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error: rawError, reset }: { error: unknown; reset: () => void }) {
  const error = rawError as Error;
  const router = useRouter();
  const chunkDesatualizado = ehErroChunkDesatualizado(error);
  useEffect(() => {
    logger.error("route.error_boundary", { error });
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    // Página aberta antes de uma publicação tenta carregar chunk que já não
    // existe no servidor (sintoma: "esta página não carregou" ao navegar ou
    // filtrar, e "tentar novamente" funciona). Recarrega uma única vez para
    // pegar a versão atual; a trava em sessionStorage evita laço de reload.
    if (chunkDesatualizado && typeof window !== "undefined") {
      const chave = "chunk-reload-unico";
      const ultimo = Number(window.sessionStorage.getItem(chave) ?? 0);
      // Trava com validade: evita laço de reload, mas não bloqueia para
      // sempre uma recuperação legítima após nova publicação na sessão.
      if (!ultimo || Date.now() - ultimo > 5 * 60_000) {
        window.sessionStorage.setItem(chave, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error, chunkDesatualizado]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado. Tente novamente ou volte para o início.
        </p>
        {error?.message ? (
          <p className="mt-3 break-words rounded-md bg-muted px-3 py-2 font-mono text-[11px] text-muted-foreground">
            {error.name ? `${error.name}: ` : ""}
            {error.message}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (chunkDesatualizado) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tente novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "GESTÃO SAÚDE ORIXIMINÁ - SMS" },
      {
        name: "description",
        content:
          "Sistema de Gestão de Frequência e Folha da Secretaria Municipal de Saúde de Oriximiná",
      },
      { name: "author", content: "SMS Oriximiná" },
      { property: "og:title", content: "GESTÃO SAÚDE ORIXIMINÁ - SMS" },
      {
        property: "og:description",
        content:
          "Sistema de Gestão de Frequência e Folha da Secretaria Municipal de Saúde de Oriximiná",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "theme-color", content: "#0d9488" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "SMS Oriximiná" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Manrope:wght@500;600;700;800&family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" translate="no" className="notranslate">
      <head>
        <meta name="google" content="notranslate" />
        <HeadContent />
      </head>
      <body>
         {" "}
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    installBrowserErrorHandlers();
    registerServiceWorker();
    const shouldRefresh = createAuthRefreshDecision();
    const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!shouldRefresh(event, session?.user.id ?? null)) return;
      
      if (event === "SIGNED_OUT") {
        // LGPD: Purge compulsório no logout
        queryClient.clear();
        localStorage.clear();
        sessionStorage.clear();
        if ('caches' in window) {
          const names = await caches.keys();
          await Promise.all(names.map(name => caches.delete(name)));
        }
      } else {
        void queryClient.invalidateQueries();
      }
      
      void router.invalidate();
    });

    return () => data.subscription.unsubscribe();
  }, [queryClient, router]);

  const supabaseConfigScript = useMemo(
    () =>
      `window.__SUPABASE_CONFIG__=${JSON.stringify({
        url: import.meta.env.VITE_SUPABASE_URL ?? "",
        publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
      })};`,
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider>
        <TermoAceiteProvider>
          <PdfPosicaoProvider>
            <script dangerouslySetInnerHTML={{ __html: supabaseConfigScript }} />
            <NetworkBanner />
            <Outlet />
            <AvisoModal />
            <Toaster richColors position="top-right" />
          </PdfPosicaoProvider>
        </TermoAceiteProvider>
      </ConfirmProvider>

    </QueryClientProvider>
  );
}
