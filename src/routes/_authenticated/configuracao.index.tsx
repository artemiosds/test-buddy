import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { OfflineButton } from "@/components/shared/OfflineButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Save, Settings2, Upload, Building2, Users, CalendarClock, Image, BrainCircuit, Mail, Wrench, Calculator } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { HsmConfigSection } from "@/components/hsm-expert/hsm-config-section";
import { SmtpConfigSection } from "@/components/configuracoes/smtp-config-section";
import { R2DiagnosticoSection } from "@/components/configuracoes/r2-diagnostico-section";
import { FolhaFinanceiraSection } from "@/components/configuracoes/folha-financeira-section";
import { DEFAULT_FINANCEIRO, parseFinanceiro, validarFinanceiro, type ParametrosFinanceiros } from "@/lib/folha-financeira";
import { maskCpf, formatCpf } from "@/lib/lgpd";

/** CPF: só dígitos, com dígitos verificadores. Vazio é permitido (campo opcional). */
function cpfValido(valor: string): boolean {
  const d = valor.replace(/\D/g, "");
  if (!d) return true;
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(d[i]) * (tamanho + 1 - i);
    const digito = ((soma * 10) % 11) % 10;
    if (digito !== Number(d[tamanho])) return false;
  }
  return true;
}

/** URL assinada/pública antiga do bucket -> caminho permanente no storage.
 *  URL externa (fora do bucket) é mantida como está. */
function caminhoStorage(valor: string): string {
  const m = valor.match(/\/storage\/v1\/object\/(?:sign|public)\/assinaturas\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : valor;
}

function hojeLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** CPF mascarado fora de foco (***.567.890-**); completo só enquanto edita. */
function CpfField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [focado, setFocado] = useState(false);
  const digitos = value.replace(/\D/g, "");
  return (
    <div>
      <Label>{label}</Label>
      <Input
        inputMode="numeric"
        autoComplete="off"
        placeholder="000.000.000-00"
        value={focado ? formatCpf(digitos) === "—" ? "" : formatCpf(digitos) : digitos ? maskCpf(digitos) : ""}
        onFocus={() => setFocado(true)}
        onBlur={() => setFocado(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 11))}
      />
      {digitos && !cpfValido(digitos) && (
        <p className="mt-1 text-xs text-destructive">CPF inválido — confira os dígitos.</p>
      )}
    </div>
  );
}


export const Route = createFileRoute("/_authenticated/configuracao/")({ 
  head: () => ({ meta: [
    { title: "Configuração Municipal | HSM Gestão" },
    { name: "description", content: "Configurações institucionais, gestão, prazos, documentos e serviços da Secretaria Municipal de Saúde." },
    { property: "og:title", content: "Configuração Municipal | HSM Gestão" },
    { property: "og:description", content: "Dados municipais e configurações dos serviços da gestão de saúde." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ConfiguracaoPage,
});

type Endereco = {
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
};

type PdfConfig = {
  logo_size: number;
  logo_x: number;
  logo_y: number;
};

type FormState = {
  nome_municipio: string;
  uf: string;
  codigo_ibge: string;
  cnpj_prefeitura: string;
  razao_social: string;
  site_oficial: string;
  telefone: string;
  email_institucional: string;
  gestor_nome: string;
  gestor_cpf: string;
  vice_gestor_nome: string;
  vice_gestor_cpf: string;
  secretario_saude_nome: string;
  secretario_saude_cpf: string;
  brasao_url: string;
  logotipo_url: string;
  endereco: Endereco;
  dias_aviso_prazo_fechamento: string;
  limite_he_50: string;
  limite_he_100: string;
  limite_plantoes: string;
  mensagem_topo: string;
  permitir_envio_fora_prazo: boolean;
  permitir_envio_fora_prazo_ate: string;
  permitir_envio_fora_prazo_motivo: string;
  permitir_envio_fora_prazo_por: string;
  permitir_envio_fora_prazo_em: string;
  pdf_config: PdfConfig;
  financeiro: ParametrosFinanceiros;
};

const DEFAULT_PDF_CONFIG: PdfConfig = {
  logo_size: 18,
  logo_x: 14,
  logo_y: 8,
};

const EMPTY: FormState = {
  nome_municipio: "Oriximiná",
  uf: "PA",
  codigo_ibge: "",
  cnpj_prefeitura: "",
  razao_social: "",
  site_oficial: "",
  telefone: "",
  email_institucional: "",
  gestor_nome: "",
  gestor_cpf: "",
  vice_gestor_nome: "",
  vice_gestor_cpf: "",
  secretario_saude_nome: "",
  secretario_saude_cpf: "",
  brasao_url: "",
  logotipo_url: "",
  endereco: {},
  dias_aviso_prazo_fechamento: "5",
  limite_he_50: "",
  limite_he_100: "",
  limite_plantoes: "",
  mensagem_topo: "",
  permitir_envio_fora_prazo: false,
  permitir_envio_fora_prazo_ate: "",
  permitir_envio_fora_prazo_motivo: "",
  permitir_envio_fora_prazo_por: "",
  permitir_envio_fora_prazo_em: "",
  pdf_config: DEFAULT_PDF_CONFIG,
  financeiro: DEFAULT_FINANCEIRO,
};

function ConfiguracaoPage() {
  const qc = useQueryClient();
  const { has, isLoading: permLoading } = usePermissions();
  const { data: userCtx, isLoading: userLoading } = useCurrentUser();
  const canManage = !!userCtx?.is_master || has("configuracao.editar");
  const podeAuditarFinanceiro = !!userCtx?.is_master || has("auditoria.visualizar");

  const [form, setForm] = useState<FormState>(EMPTY);
  const [uploadingBrasao, setUploadingBrasao] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  // Folha financeira: base salva (para detectar alterações) e níveis de cargo pendentes.
  const [financeiroOriginal, setFinanceiroOriginal] = useState<string>(JSON.stringify(DEFAULT_FINANCEIRO));
  const [niveisPendentes, setNiveisPendentes] = useState<Record<string, string | null>>({});
  const [brasaoPreview, setBrasaoPreview] = useState("");
  const [logotipoPreview, setLogotipoPreview] = useState("");
  // Exceção de prazo como estava salva (para exigir vigência/motivo só ao ligar/alterar).
  const [excecaoOriginal, setExcecaoOriginal] = useState("");

  const { data: config, isLoading } = useQuery({
    queryKey: ["municipio-config"],
    // Consulta só depois da trava: quem não gerencia não baixa a configuração
    // (que contém CPFs) nem para descartar na tela.
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("municipio_config")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!config) return;
    const end = (config.endereco ?? {}) as Endereco;
    const params = (config.parametros ?? {}) as Record<string, unknown>;
    const asStr = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(v));
    setForm({
      nome_municipio: config.nome_municipio ?? "Oriximiná",
      uf: config.uf ?? "PA",
      codigo_ibge: config.codigo_ibge ?? "",
      cnpj_prefeitura: config.cnpj_prefeitura ?? "",
      razao_social: config.razao_social ?? "",
      site_oficial: config.site_oficial ?? "",
      telefone: config.telefone ?? "",
      email_institucional: config.email_institucional ?? "",
      gestor_nome: config.gestor_nome ?? "",
      gestor_cpf: config.gestor_cpf ?? "",
      vice_gestor_nome: config.vice_gestor_nome ?? "",
      vice_gestor_cpf: config.vice_gestor_cpf ?? "",
      secretario_saude_nome: config.secretario_saude_nome ?? "",
      secretario_saude_cpf: config.secretario_saude_cpf ?? "",
      brasao_url: config.brasao_url ?? "",
      logotipo_url: config.logotipo_url ?? "",
      endereco: end ?? {},
      dias_aviso_prazo_fechamento: asStr(params.dias_aviso_prazo_fechamento) || "5",
      limite_he_50: asStr(params.limite_he_50),
      limite_he_100: asStr(params.limite_he_100),
      limite_plantoes: asStr(params.limite_plantoes),
      mensagem_topo: typeof params.mensagem_topo === "string" ? params.mensagem_topo : "",
      permitir_envio_fora_prazo: params.permitir_envio_fora_prazo === true,
      permitir_envio_fora_prazo_ate: asStr(params.permitir_envio_fora_prazo_ate),
      permitir_envio_fora_prazo_motivo: asStr(params.permitir_envio_fora_prazo_motivo),
      permitir_envio_fora_prazo_por: asStr(params.permitir_envio_fora_prazo_por),
      permitir_envio_fora_prazo_em: asStr(params.permitir_envio_fora_prazo_em),
      pdf_config: (params.pdf_config as PdfConfig) || DEFAULT_PDF_CONFIG,
      financeiro: parseFinanceiro(params.financeiro),
    });
    setFinanceiroOriginal(JSON.stringify(parseFinanceiro(params.financeiro)));
    setNiveisPendentes({});
    setExcecaoOriginal(JSON.stringify({
      ligado: params.permitir_envio_fora_prazo === true,
      ate: asStr(params.permitir_envio_fora_prazo_ate),
      motivo: asStr(params.permitir_envio_fora_prazo_motivo),
    }));
  }, [config]);

  // Prévia do brasão/logotipo: o dado gravado é o caminho no storage;
  // a URL assinada (curta) é gerada só para exibir, nunca gravada.
  useEffect(() => {
    let vivo = true;
    const resolver = async (valor: string, set: (v: string) => void) => {
      if (!valor) return set("");
      if (/^https?:\/\//.test(valor)) return set(valor);
      const { data } = await supabase.storage.from("assinaturas").createSignedUrl(valor, 3600);
      if (vivo) set(data?.signedUrl ?? "");
    };
    void resolver(form.brasao_url, setBrasaoPreview);
    void resolver(form.logotipo_url, setLogotipoPreview);
    return () => { vivo = false; };
  }, [form.brasao_url, form.logotipo_url]);

  const financeiroAlterado =
    JSON.stringify(form.financeiro) !== financeiroOriginal || Object.keys(niveisPendentes).length > 0;
  useEffect(() => {
    if (!financeiroAlterado) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [financeiroAlterado]);
  const descartarFinanceiro = () => {
    setForm((f) => ({ ...f, financeiro: JSON.parse(financeiroOriginal) as ParametrosFinanceiros }));
    setNiveisPendentes({});
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.nome_municipio.trim()) throw new Error("Nome do município é obrigatório");
      for (const [rotulo, valor] of [
        ["CPF do Prefeito(a)", form.gestor_cpf],
        ["CPF do Vice-Prefeito(a)", form.vice_gestor_cpf],
        ["CPF do Secretário(a) de Saúde", form.secretario_saude_cpf],
      ] as const) {
        if (!cpfValido(valor)) throw new Error(`${rotulo} inválido — confira os dígitos antes de salvar.`);
      }
      const excecaoAtual = JSON.stringify({
        ligado: form.permitir_envio_fora_prazo,
        ate: form.permitir_envio_fora_prazo_ate,
        motivo: form.permitir_envio_fora_prazo_motivo.trim(),
      });
      const excecaoAlterada = excecaoAtual !== excecaoOriginal;
      if (form.permitir_envio_fora_prazo && excecaoAlterada) {
        if (!form.permitir_envio_fora_prazo_ate || form.permitir_envio_fora_prazo_ate < hojeLocal()) {
          throw new Error("Exceção de prazo: informe a vigência (data final, hoje ou futura).");
        }
        if (form.permitir_envio_fora_prazo_motivo.trim().length < 5) {
          throw new Error("Exceção de prazo: informe o motivo (mínimo 5 caracteres).");
        }
      }
      const erroFin = validarFinanceiro(form.financeiro);
      if (erroFin) throw new Error(`Folha financeira: ${erroFin}`);
      // Níveis de cargo alterados na Folha financeira: grava junto com o salvar principal
      // e confirma que cada linha foi realmente atualizada (RLS pode filtrar em silêncio).
      for (const [cargoId, nivel] of Object.entries(niveisPendentes)) {
        const { data, error } = await supabase.from("cargos").update({ nivel: (nivel || null) as never }).eq("id", cargoId).select("id");
        if (error) throw new Error(`Não foi possível alterar o nível do cargo: ${error.message}`);
        if (!data?.length) throw new Error("Sem permissão para alterar o nível de um dos cargos. Nada foi salvo na configuração.");
      }
      const payload = {
        nome_municipio: form.nome_municipio.trim(),
        uf: form.uf.trim().toUpperCase() || "PA",
        codigo_ibge: form.codigo_ibge.trim() || null,
        cnpj_prefeitura: form.cnpj_prefeitura.trim() || null,
        razao_social: form.razao_social.trim() || null,
        site_oficial: form.site_oficial.trim() || null,
        telefone: form.telefone.trim() || null,
        email_institucional: form.email_institucional.trim() || null,
        gestor_nome: form.gestor_nome.trim() || null,
        gestor_cpf: form.gestor_cpf.replace(/\D/g, "") ? formatCpf(form.gestor_cpf) : null,
        vice_gestor_nome: form.vice_gestor_nome.trim() || null,
        vice_gestor_cpf: form.vice_gestor_cpf.replace(/\D/g, "") ? formatCpf(form.vice_gestor_cpf) : null,
        secretario_saude_nome: form.secretario_saude_nome.trim() || null,
        secretario_saude_cpf: form.secretario_saude_cpf.replace(/\D/g, "") ? formatCpf(form.secretario_saude_cpf) : null,
        // Grava o caminho no storage, nunca URL assinada expirável.
        brasao_url: form.brasao_url ? caminhoStorage(form.brasao_url) : null,
        logotipo_url: form.logotipo_url ? caminhoStorage(form.logotipo_url) : null,
        endereco: form.endereco as unknown as never,
        parametros: {
          ...(((config?.parametros ?? {}) as Record<string, unknown>) || {}),
          dias_aviso_prazo_fechamento: Number(form.dias_aviso_prazo_fechamento) || 5,
          limite_he_50: form.limite_he_50 === "" ? null : Number(form.limite_he_50),
          limite_he_100: form.limite_he_100 === "" ? null : Number(form.limite_he_100),
          limite_plantoes: form.limite_plantoes === "" ? null : Number(form.limite_plantoes),
          mensagem_topo: form.mensagem_topo.trim() || null,
          permitir_envio_fora_prazo: form.permitir_envio_fora_prazo,
          permitir_envio_fora_prazo_ate: form.permitir_envio_fora_prazo_ate || null,
          permitir_envio_fora_prazo_motivo: form.permitir_envio_fora_prazo_motivo.trim() || null,
          // Autor/data da exceção: registrados ao ligar ou alterar a exceção.
          permitir_envio_fora_prazo_por: excecaoAlterada
            ? (userCtx?.nome_completo || userCtx?.email || userCtx?.id || null)
            : (form.permitir_envio_fora_prazo_por || null),
          permitir_envio_fora_prazo_em: excecaoAlterada
            ? new Date().toISOString()
            : (form.permitir_envio_fora_prazo_em || null),
          pdf_config: form.pdf_config,
          financeiro: form.financeiro,
        } as unknown as never,
      };
      if (config?.id) {
        const { error } = await supabase
          .from("municipio_config")
          .update(payload)
          .eq("id", config.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("municipio_config").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Configuração salva com sucesso");
      setFinanceiroOriginal(JSON.stringify(form.financeiro));
      setNiveisPendentes({});
      qc.invalidateQueries({ queryKey: ["municipio-config"] });
      qc.invalidateQueries({ queryKey: ["municipio-parametros"] });
      qc.invalidateQueries({ queryKey: ["folha-financeira"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setEnd = (k: keyof Endereco, v: string) =>
    setForm((f) => ({ ...f, endereco: { ...f.endereco, [k]: v } }));

  async function uploadImage(
    file: File,
    kind: "brasao" | "logotipo",
    setLoading: (b: boolean) => void,
  ) {
    try {
      setLoading(true);
      const ext = file.name.split(".").pop() ?? "png";
      const path = `municipio/${kind}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("assinaturas")
        .upload(path, file, { upsert: true });
      if (error) throw error;
      // Grava só o caminho; a prévia assinada é gerada na exibição.
      setForm((f) => ({ ...f, [kind === "brasao" ? "brasao_url" : "logotipo_url"]: path }));
      toast.success(`${kind === "brasao" ? "Brasão" : "Logotipo"} carregado`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (permLoading || userLoading || (canManage && isLoading)) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando...</div>;
  }

  if (!canManage) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border bg-card p-8 text-center">
        <h1 className="text-lg font-semibold">Acesso restrito</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Você não possui permissão para gerenciar a configuração municipal.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Settings2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Configuração Municipal</h1>
          <p className="text-sm text-muted-foreground">
            Dados institucionais do município e da gestão de saúde.
          </p>
        </div>
        </div>
      <div className="shrink-0">
        <OfflineButton requireOnline onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
          <Save className="mr-2 h-4 w-4" />
          {saveMutation.isPending ? "Salvando..." : "Salvar configuração"}
        </OfflineButton>
      </div>
      </div>

      <Tabs defaultValue="municipio" className="space-y-6">
        <div className="overflow-x-auto border-b border-border">
          <TabsList aria-label="Configurações municipais" className="h-auto w-max min-w-full justify-start gap-1 rounded-none bg-transparent p-0 pb-2">
            <TabsTrigger value="municipio" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Building2 className="h-4 w-4 shrink-0" />Município</TabsTrigger>
            <TabsTrigger value="gestao" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Users className="h-4 w-4 shrink-0" />Gestão</TabsTrigger>
            <TabsTrigger value="regras" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><CalendarClock className="h-4 w-4 shrink-0" />Regras e prazos</TabsTrigger>
            <TabsTrigger value="documentos" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Image className="h-4 w-4 shrink-0" />Identidade e PDF</TabsTrigger>
            <TabsTrigger value="financeiro" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Calculator className="h-4 w-4 shrink-0" />Folha financeira</TabsTrigger>
            <TabsTrigger value="ia" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><BrainCircuit className="h-4 w-4 shrink-0" />IA HSM</TabsTrigger>
            {userCtx?.is_master && (<TabsTrigger value="email" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Mail className="h-4 w-4 shrink-0" />E-mail</TabsTrigger>)}
            {userCtx?.is_master && (<TabsTrigger value="sistema" className="gap-2 px-3 py-2.5 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none"><Wrench className="h-4 w-4 shrink-0" />Sistema</TabsTrigger>)}
          </TabsList>
        </div>
        <TabsContent value="municipio" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Município
        </h2>
        <div className="grid gap-4 md:grid-cols-6">
          <div className="md:col-span-3">
            <Label>Nome do município *</Label>
            <Input
              value={form.nome_municipio}
              onChange={(e) => setForm({ ...form, nome_municipio: e.target.value })}
            />
          </div>
          <div>
            <Label>UF</Label>
            <Input
              maxLength={2}
              value={form.uf}
              onChange={(e) => setForm({ ...form, uf: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Código IBGE</Label>
            <Input
              value={form.codigo_ibge}
              onChange={(e) => setForm({ ...form, codigo_ibge: e.target.value })}
            />
          </div>
          <div className="md:col-span-3">
            <Label>Razão social</Label>
            <Input
              value={form.razao_social}
              onChange={(e) => setForm({ ...form, razao_social: e.target.value })}
              placeholder="Prefeitura Municipal de ..."
            />
          </div>
          <div className="md:col-span-3">
            <Label>CNPJ da prefeitura</Label>
            <Input
              value={form.cnpj_prefeitura}
              onChange={(e) => setForm({ ...form, cnpj_prefeitura: e.target.value })}
              placeholder="00.000.000/0000-00"
            />
          </div>
          <div className="md:col-span-3">
            <Label>Site oficial</Label>
            <Input
              value={form.site_oficial}
              onChange={(e) => setForm({ ...form, site_oficial: e.target.value })}
              placeholder="https://"
            />
          </div>
          <div className="md:col-span-3">
            <Label>E-mail institucional</Label>
            <Input
              type="email"
              value={form.email_institucional}
              onChange={(e) => setForm({ ...form, email_institucional: e.target.value })}
            />
          </div>
          <div className="md:col-span-3">
            <Label>Telefone</Label>
            <Input
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: e.target.value })}
            />
          </div>
        </div>
      </section>
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Endereço
        </h2>
        <div className="grid gap-4 md:grid-cols-6">
          <div className="md:col-span-4">
            <Label>Logradouro</Label>
            <Input
              value={form.endereco.logradouro ?? ""}
              onChange={(e) => setEnd("logradouro", e.target.value)}
            />
          </div>
          <div>
            <Label>Número</Label>
            <Input
              value={form.endereco.numero ?? ""}
              onChange={(e) => setEnd("numero", e.target.value)}
            />
          </div>
          <div>
            <Label>CEP</Label>
            <Input
              value={form.endereco.cep ?? ""}
              onChange={(e) => setEnd("cep", e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Complemento</Label>
            <Input
              value={form.endereco.complemento ?? ""}
              onChange={(e) => setEnd("complemento", e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Bairro</Label>
            <Input
              value={form.endereco.bairro ?? ""}
              onChange={(e) => setEnd("bairro", e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Cidade</Label>
            <Input
              value={form.endereco.cidade ?? ""}
              onChange={(e) => setEnd("cidade", e.target.value)}
            />
          </div>
        </div>
      </section>
        </TabsContent>
        <TabsContent value="gestao" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Gestão
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label>Prefeito(a)</Label>
            <Input
              value={form.gestor_nome}
              onChange={(e) => setForm({ ...form, gestor_nome: e.target.value })}
            />
          </div>
          <CpfField label="CPF do Prefeito(a)" value={form.gestor_cpf} onChange={(v) => setForm({ ...form, gestor_cpf: v })} />
          <div>
            <Label>Vice-Prefeito(a)</Label>
            <Input
              value={form.vice_gestor_nome}
              onChange={(e) => setForm({ ...form, vice_gestor_nome: e.target.value })}
            />
          </div>
          <CpfField label="CPF do Vice-Prefeito(a)" value={form.vice_gestor_cpf} onChange={(v) => setForm({ ...form, vice_gestor_cpf: v })} />
          <div>
            <Label>Secretário(a) Municipal de Saúde</Label>
            <Input
              value={form.secretario_saude_nome}
              onChange={(e) => setForm({ ...form, secretario_saude_nome: e.target.value })}
            />
          </div>
          <CpfField label="CPF do Secretário(a) de Saúde" value={form.secretario_saude_cpf} onChange={(v) => setForm({ ...form, secretario_saude_cpf: v })} />
        </div>
      </section>
        </TabsContent>
        <TabsContent value="regras" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Parâmetros de Fechamento e Alçada
        </h2>
        <p className="text-xs text-muted-foreground">
          Aviso de prazo no painel do diretor e limites de aprovação por valor (linhas que excederem
          exigem aprovação por usuário Master).
        </p>
        <div className="grid gap-4 md:grid-cols-4">
          <div>
            <Label>Dias de aviso p/ fechamento</Label>
            <Input
              type="number"
              min={0}
              step={1}
              value={form.dias_aviso_prazo_fechamento}
              onChange={(e) => setForm({ ...form, dias_aviso_prazo_fechamento: e.target.value })}
            />
          </div>
          <div>
            <Label>Limite HE 50%</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.limite_he_50}
              placeholder="ilimitado"
              onChange={(e) => setForm({ ...form, limite_he_50: e.target.value })}
            />
          </div>
          <div>
            <Label>Limite HE 100%</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.limite_he_100}
              placeholder="ilimitado"
              onChange={(e) => setForm({ ...form, limite_he_100: e.target.value })}
            />
          </div>
          <div>
            <Label>Limite Plantões</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.limite_plantoes}
              placeholder="ilimitado"
              onChange={(e) => setForm({ ...form, limite_plantoes: e.target.value })}
            />
          </div>
        </div>
      </section>
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Avisos e regras de envio
        </h2>
        <div className="grid gap-4">
          <div>
            <Label>Mensagem de aviso no topo do sistema</Label>
            <Textarea
              rows={2}
              placeholder="Ex: Prazo de envio de frequências termina em 25/07. Após esta data, verifique com a SMS."
              value={form.mensagem_topo}
              onChange={(e) => setForm({ ...form, mensagem_topo: e.target.value })}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Deixe em branco para não exibir aviso.
            </p>
          </div>
          <label className="flex items-start gap-3 rounded-md border p-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={form.permitir_envio_fora_prazo}
              onChange={(e) => setForm({ ...form, permitir_envio_fora_prazo: e.target.checked })}
            />
            <div>
              <div className="text-sm font-medium">Permitir envio de frequência fora do prazo</div>
              <div className="text-xs text-muted-foreground">
                Se desligado, o botão "Enviar para análise" fica bloqueado após o prazo da
                competência. Se ligado, o envio é aceito e registrado em auditoria como "fora do
                prazo", somente até a vigência informada — depois dela o bloqueio volta sozinho.
              </div>
            </div>
          </label>
          {form.permitir_envio_fora_prazo && (
            <div className="grid gap-4 rounded-md border p-3 md:grid-cols-2">
              <div>
                <Label>Vigência da exceção (até)</Label>
                <Input
                  type="date"
                  min={hojeLocal()}
                  value={form.permitir_envio_fora_prazo_ate}
                  onChange={(e) => setForm({ ...form, permitir_envio_fora_prazo_ate: e.target.value })}
                />
              </div>
              <div>
                <Label>Motivo da exceção</Label>
                <Input
                  value={form.permitir_envio_fora_prazo_motivo}
                  placeholder="Ex.: instabilidade no sistema na semana do fechamento"
                  onChange={(e) => setForm({ ...form, permitir_envio_fora_prazo_motivo: e.target.value })}
                />
              </div>
              {form.permitir_envio_fora_prazo_por && (
                <p className="text-xs text-muted-foreground md:col-span-2">
                  Exceção registrada por {form.permitir_envio_fora_prazo_por}
                  {form.permitir_envio_fora_prazo_em
                    ? ` em ${new Date(form.permitir_envio_fora_prazo_em).toLocaleString("pt-BR")}`
                    : ""}
                  .
                </p>
              )}
            </div>
          )}
        </div>
      </section>
        </TabsContent>
        <TabsContent value="documentos" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Identidade Visual
        </h2>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Brasão do município</Label>
            <div className="flex items-center gap-3">
              {brasaoPreview ? (
                <img
                  src={brasaoPreview}
                  alt="Brasão"
                  className="h-16 w-16 rounded border object-contain bg-muted/30"
                />
              ) : (
                <div className="h-16 w-16 rounded border bg-muted/30" />
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                <Upload className="h-4 w-4" />
                {uploadingBrasao ? "Enviando..." : "Enviar imagem"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadImage(f, "brasao", setUploadingBrasao);
                  }}
                />
              </label>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Logotipo da SMS</Label>
            <div className="flex items-center gap-3">
              {logotipoPreview ? (
                <img
                  src={logotipoPreview}
                  alt="Logotipo"
                  className="h-16 w-16 rounded border object-contain bg-muted/30"
                />
              ) : (
                <div className="h-16 w-16 rounded border bg-muted/30" />
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                <Upload className="h-4 w-4" />
                {uploadingLogo ? "Enviando..." : "Enviar imagem"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadImage(f, "logotipo", setUploadingLogo);
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </section>
          <section className="space-y-4 border-b border-border pb-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Configuração de Documentos (PDF)
        </h2>
        <p className="text-xs text-muted-foreground">
          Ajuste o tamanho e a posição da logo nos documentos gerados.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <Label>Tamanho da Logo (mm)</Label>
            <Input
              type="number"
              value={form.pdf_config.logo_size}
              onChange={(e) =>
                setForm({
                  ...form,
                  pdf_config: { ...form.pdf_config, logo_size: Number(e.target.value) },
                })
              }
            />
          </div>
          <div>
            <Label>Posição X (Esquerda/Direita)</Label>
            <Input
              type="number"
              value={form.pdf_config.logo_x}
              onChange={(e) =>
                setForm({
                  ...form,
                  pdf_config: { ...form.pdf_config, logo_x: Number(e.target.value) },
                })
              }
            />
          </div>
          <div>
            <Label>Posição Y (Cima/Baixo)</Label>
            <Input
              type="number"
              value={form.pdf_config.logo_y}
              onChange={(e) =>
                setForm({
                  ...form,
                  pdf_config: { ...form.pdf_config, logo_y: Number(e.target.value) },
                })
              }
            />
          </div>
        </div>
      </section>
        </TabsContent>
        <TabsContent value="financeiro" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <FolhaFinanceiraSection
            value={form.financeiro}
            onChange={(financeiro) => setForm((f) => ({ ...f, financeiro }))}
            niveisPendentes={niveisPendentes}
            onNiveisPendentes={setNiveisPendentes}
            alterado={financeiroAlterado}
            onDescartar={descartarFinanceiro}
            onSalvar={() => saveMutation.mutate()}
            salvando={saveMutation.isPending}
            podeEditar={canManage}
            podeAuditar={podeAuditarFinanceiro}
          />
        </TabsContent>
        <TabsContent value="ia" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <HsmConfigSection />
        </TabsContent>
        <TabsContent value="email" forceMount className="space-y-6 data-[state=inactive]:hidden">
          {userCtx?.is_master && <SmtpConfigSection />}
          {userCtx?.is_master && (
        <section className="space-y-4 border-b border-border pb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Comunicações (SMTP)
            </h2>
            <Link to="/smtp-test">
              <Button variant="outline" size="sm">
                Diagnóstico SMTP
              </Button>
            </Link>
          </div>
          <div className="rounded-md bg-muted/50 p-4 text-xs text-muted-foreground border-l-4 border-primary">
            <p className="font-semibold mb-2 text-foreground flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              Configuração do Gmail (Recomendado):
            </p>
            <div className="space-y-2">
              <p>
                Para enviar via Gmail, você deve usar uma <strong>Senha de App</strong> (App Password), 
                pois o Google bloqueia o acesso por senha comum.
              </p>
              <ul className="list-disc list-inside space-y-1">
                <li><strong>SMTP_HOST</strong>: smtp.gmail.com</li>
                <li><strong>SMTP_PORT</strong>: 587</li>
                <li><strong>SMTP_USER</strong>: seu-email@gmail.com</li>
                <li><strong>SMTP_PASSWORD</strong>: sua-senha-de-app-de-16-digitos</li>
                <li><strong>SMTP_FROM</strong>: seu-email@gmail.com</li>
              </ul>
              <p className="mt-2 text-[10px] italic">
                * As variáveis devem ser adicionadas em <strong>Settings &gt; Environment Variables</strong> no editor.
              </p>
            </div>
          </div>
        </section>
      )}
        </TabsContent>
        <TabsContent value="sistema" forceMount className="space-y-6 data-[state=inactive]:hidden">
          {userCtx?.is_master && <R2DiagnosticoSection />}
          {userCtx?.is_master && (
        <section className="space-y-3 border-b border-border pb-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Cadastros institucionais (Master)
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <a
              href="/tipos-unidade"
              className="flex items-center justify-between rounded-md border p-4 hover:bg-accent transition"
            >
              <div>
                <div className="text-sm font-medium">Tipos de Unidade</div>
                <div className="text-xs text-muted-foreground">
                  Gerenciar UBS, Hospital, CAPS, etc.
                </div>
              </div>
              <span className="text-sm text-primary">Abrir →</span>
            </a>
            <a
              href="/feriados"
              className="flex items-center justify-between rounded-md border p-4 hover:bg-accent transition"
            >
              <div>
                <div className="text-sm font-medium">Calendário de Feriados</div>
                <div className="text-xs text-muted-foreground">
                  Feriados municipais, estaduais e nacionais.
                </div>
              </div>
              <span className="text-sm text-primary">Abrir →</span>
            </a>
          </div>
        </section>
      )}
        </TabsContent>
      </Tabs>


    </div>
  );
}
