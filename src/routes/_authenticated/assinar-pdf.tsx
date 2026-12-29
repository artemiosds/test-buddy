import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PDFSignatureEditor } from "@/components/pdf/PDFSignatureEditor";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";

/**
 * P0 28/12/2026: documento interno por ID, nunca fileUrl arbitrário.
 * Links antigos com fileUrl só são aceitos se apontarem para o endpoint
 * interno /api/public/documento-pdf/<id> desta própria aplicação; o ID é
 * extraído e o PDF é buscado com a sessão do usuário (o endpoint exige
 * Bearer e só libera autor ou Master).
 */
export const Route = createFileRoute("/_authenticated/assinar-pdf")({
  validateSearch: (search: Record<string, unknown>) => {
    return {
      documentoId:
        typeof search.documentoId === "string" ? search.documentoId : undefined,
      fileUrl: typeof search.fileUrl === "string" ? search.fileUrl : undefined,
      fileName:
        typeof search.fileName === "string" && search.fileName
          ? search.fileName
          : "documento.pdf",
    };
  },
  component: AssinarPdfPage,
});

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extrairDocumentoId(
  documentoId: string | undefined,
  fileUrl: string | undefined,
): string | null {
  if (documentoId && ID_RE.test(documentoId)) return documentoId;
  if (!fileUrl) return null;
  try {
    const url = new URL(fileUrl, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    const m = url.pathname.match(/^\/api\/public\/documento-pdf\/([^/]+)$/);
    if (m && ID_RE.test(m[1])) return m[1];
    return null;
  } catch {
    return null;
  }
}

function AssinarPdfPage() {
  const { documentoId, fileUrl, fileName } = Route.useSearch();
  const { data: userContext, isLoading: userLoading } = useCurrentUser();
  const { has, isLoading: permsLoading } = usePermissions();
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const podeAssinar = !!userContext?.is_master || has("assinatura.aplicar");
  const id = extrairDocumentoId(documentoId, fileUrl);

  useEffect(() => {
    if (!id || !podeAssinar) return;
    let objectUrl: string | null = null;
    let cancelado = false;
    (async () => {
      try {
        const { data: sessao } = await supabase.auth.getSession();
        const token = sessao.session?.access_token;
        if (!token) throw new Error("Sessão expirada. Faça login novamente.");
        const resposta = await fetch(`/api/public/documento-pdf/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resposta.ok) {
          const texto = await resposta.text().catch(() => "");
          throw new Error(
            texto || `Não foi possível abrir o documento (HTTP ${resposta.status}).`,
          );
        }
        const blob = await resposta.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelado) setPdfUrl(objectUrl);
      } catch (e) {
        if (!cancelado) {
          setErro(e instanceof Error ? e.message : "Falha ao abrir o documento.");
        }
      }
    })();
    return () => {
      cancelado = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, podeAssinar]);

  if (userLoading || permsLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando...</div>;
  }

  if (!podeAssinar) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border bg-card p-8 text-center">
        <h1 className="text-lg font-semibold">Acesso restrito</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Assinar documentos exige a permissão de aplicar assinatura. Solicite
          ao administrador se precisar assinar.
        </p>
      </div>
    );
  }

  if (!id) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-xl font-semibold">Nenhum documento interno selecionado</h1>
        <p className="text-muted-foreground mt-2">
          Abra o documento a partir de Documentos Emitidos. Endereços externos
          não são aceitos para assinatura oficial.
        </p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-xl font-semibold">Não foi possível abrir o documento</h1>
        <p className="text-muted-foreground mt-2">{erro}</p>
      </div>
    );
  }

  if (!pdfUrl) {
    return <div className="p-6 text-sm text-muted-foreground">Abrindo documento...</div>;
  }

  return (
    <div className="h-[calc(100vh-80px)] -m-6">
      <PDFSignatureEditor fileUrl={pdfUrl} fileName={fileName} documentoId={id} />
    </div>
  );
}
