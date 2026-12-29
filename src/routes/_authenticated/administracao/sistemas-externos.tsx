import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SistemasExternosGrid } from "@/components/sistemas-externos/SistemasExternosGrid";
import { Globe, Plus, History, LayoutDashboard } from "lucide-react";
import { OfflineButton } from "@/components/shared/OfflineButton";
import { SistemaExternoDialog } from "@/components/sistemas-externos/SistemaExternoDialog";
import { AuditSSOView } from "@/components/sistemas-externos/AuditSSOView";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Form } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { verificarPermissaoMaster } from "@/lib/sistemas-externos-admin.functions";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";


export const Route = createFileRoute("/_authenticated/administracao/sistemas-externos")({ 
  component: SistemasExternosPage,
});

function SistemasExternosPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const form = useForm();
  const { data: userContext, isLoading: userLoading } = useCurrentUser();
  const { has, isLoading: permsLoading } = usePermissions();
  const isMaster = userContext?.is_master;
  // P0 28/12/2026: página de administração SSO travada por permissão.
  // configuracao.visualizar NÃO entra: inclui o perfil CONSULTA.
  const podeAdministrar =
    !!isMaster || has("sistema.administrar") || has("configuracao.editar");

  if (userLoading || permsLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando...</div>;
  }
  if (!podeAdministrar) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border bg-card p-8 text-center">
        <h1 className="text-lg font-semibold">Acesso restrito</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A administração de sistemas externos e a auditoria SSO são restritas
          a usuários Master ou com permissão de configuração.
        </p>
      </div>
    );
  }

  return (
    <Form {...form}>
      <div className="flex-1 space-y-4 p-4 pt-6 md:p-8">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Globe className="h-8 w-8 text-primary" />
            Ecossistema de Saúde
          </h2>
          <p className="text-muted-foreground">
            Integração Centralizada & SSO — Secretaria Municipal de Saúde de Oriximiná.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isMaster && (
            <OfflineButton size="sm" onClick={() => setDialogOpen(true)} requireOnline>
              <Plus className="mr-2 h-4 w-4" />
              Novo Sistema
            </OfflineButton>
          )}
        </div>
      </div>

      <Tabs defaultValue="grid" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 max-w-[400px]">
          <TabsTrigger value="grid" className="flex items-center gap-2">
            <LayoutDashboard className="h-4 w-4" />
            Sistemas
          </TabsTrigger>
          <TabsTrigger value="audit" className="flex items-center gap-2">
            <History className="h-4 w-4" />
            Auditoria SSO
          </TabsTrigger>
        </TabsList>

        <TabsContent value="grid" className="space-y-4">
          <SistemasExternosGrid />
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          <AuditSSOView />
        </TabsContent>
      </Tabs>

      <SistemaExternoDialog 
        open={dialogOpen} 
        onOpenChange={setDialogOpen} 
      />
      </div>
    </Form>
  );
}
