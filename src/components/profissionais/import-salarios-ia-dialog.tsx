import { useState, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { FileText, Loader2, AlertCircle, CheckCircle2, Search, X, Cpu } from "lucide-react";
import { toast } from "sonner";
import { extractPdfAoa } from "@/lib/piso-pdf";
import { useServerFn } from "@tanstack/react-start";
import { extrairSalariosPDF, salvarSalariosImportados, type SalarioExtraido } from "@/lib/salarios-ia.functions";
import { listarProvedoresIA } from "@/lib/piso-ia-provedores.functions";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

interface PreviewItem extends SalarioExtraido {
  status: "pronto" | "ambiguo" | "nao_encontrado";
  profissionalId?: string;
  profissionalNome?: string;
  selecionado: boolean;
}

export function ImportSalariosPdfDialog({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
  const [step, setStep] = useState<"upload" | "processing" | "preview" | "summary">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<PreviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState({ total: 0, conferidos: 0, atualizados: 0, falhas: 0, modelo: "" });
  
  // Configuração da IA
  const [modoIA, setModoIA] = useState<"automatico" | "manual">("automatico");
  const [provedorSelecionado, setProvedorSelecionado] = useState<string | null>(null);
  const [permitirFailover, setPermitirFailover] = useState(true);

  const { data: provedoresData } = useQuery({
    queryKey: ["piso-ia-provedores"],
    queryFn: () => listarProvedoresIA(),
    enabled: open
  });

  const provedoresAtivos = useMemo(() => 
    (provedoresData?.provedores || []).filter(p => p.ativo), 
    [provedoresData]
  );

  const processarIA = useServerFn(extrairSalariosPDF);
  const salvarImport = useServerFn(salvarSalariosImportados);

  const reset = () => {
    setStep("upload");
    setFile(null);
    setPreviewData([]);
    setLoading(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f && f.type === "application/pdf") {
      setFile(f);
    } else {
      toast.error("Por favor, selecione um arquivo PDF válido.");
    }
  };

  const iniciarExtracao = async () => {
    if (!file) return;
    setLoading(true);
    setStep("processing");

    try {
      // 1. Extração de texto bruta do PDF
      const aoa = await extractPdfAoa(file);
      const texto = aoa.map(row => row.join(" | ")).join("\n");

      // 2. IA para estruturar os dados (utilizando as configurações de provedor)
      const { dados, modelo, tentativas_falhas } = await processarIA({ 
        data: { 
          texto,
          provedorId: modoIA === "manual" ? provedorSelecionado : null,
          permitirFailover
        } 
      });

      if (tentativas_falhas?.length > 0) {
        const resumo = tentativas_falhas.map(f => `${f.provedor}`).join(", ");
        toast.info(`Nota: Provedores falharam (${resumo}), failover utilizado com sucesso.`);
      }

      // 3. Casamento com banco de dados
      const processados: PreviewItem[] = [];
      for (const item of dados) {
        // Tenta por matrícula ou CPF
        const ident = item.identificador?.replace(/\D/g, "");
        const { data: matches } = await supabase
          .from("profissionais")
          .select("id, nome_completo, matricula, cpf")
          .or(`matricula.eq.${item.identificador},cpf.eq.${ident}`)
          .is("deleted_at", null);

        let status: PreviewItem["status"] = "nao_encontrado";
        let pId: string | undefined;
        let pNome: string | undefined;

        if (matches && matches.length === 1) {
          status = "pronto";
          pId = matches[0].id;
          pNome = matches[0].nome_completo;
        } else if (matches && matches.length > 1) {
          status = "ambiguo";
        }

        processados.push({
          ...item,
          status,
          profissionalId: pId,
          profissionalNome: pNome,
          selecionado: status === "pronto"
        });
      }

      setPreviewData(processados);
      setSummary(prev => ({ ...prev, modelo }));
      setStep("preview");
    } catch (err: any) {
      toast.error(err.message || "Erro ao processar PDF");
      setStep("upload");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    const paraSalvar = previewData
      .filter(item => item.selecionado && item.profissionalId)
      .map(item => ({
        id: item.profissionalId!,
        salario_base: item.salario_base,
        salario_bruto: item.salario_bruto,
        salario_liquido: item.salario_liquido,
        horas_extras: item.horas_extras,
        adicional_noturno: item.adicional_noturno,
        gratificacao_incentivo: item.gratificacao_incentivo,
        vencimento_liquido: item.vencimento_liquido,
      }));

    if (paraSalvar.length === 0) {
      toast.warning("Nenhum profissional válido selecionado.");
      return;
    }

    setLoading(true);
    try {
      const res = await salvarImport({ data: paraSalvar });
      const falhas = res.falhas?.length ?? 0;
      setSummary(prev => ({
        ...prev,
        total: previewData.length,
        conferidos: res.total,
        atualizados: res.sucesso,
        falhas,
      }));
      setStep("summary");
      if (falhas > 0) {
        toast.error(
          `Importação parcial: ${res.sucesso} de ${res.total} gravados; ${falhas} não foram gravados.`,
        );
      } else {
        toast.success("Importação concluída com sucesso!");
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar dados.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!loading) onOpenChange(o); }}>
      <DialogContent className={step === "preview" ? "max-w-6xl w-[95vw]" : "max-w-md"}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Importar Salários via PDF (IA)
          </DialogTitle>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4 py-4">
            <div className="space-y-4 rounded-md border p-4 bg-muted/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-muted-foreground" />
                  <Label htmlFor="ia-auto" className="text-sm font-medium">Modo Automático</Label>
                </div>
                <Switch 
                  id="ia-auto" 
                  checked={modoIA === "automatico"} 
                  onCheckedChange={(v) => setModoIA(v ? "automatico" : "manual")} 
                />
              </div>

              {modoIA === "manual" && (
                <div className="space-y-3 pt-2 border-t">
                  <div className="space-y-2">
                    <Label className="text-xs">Escolher Provedor</Label>
                    <Select 
                      value={provedorSelecionado || ""} 
                      onValueChange={setProvedorSelecionado}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Selecione uma IA ativa" />
                      </SelectTrigger>
                      <SelectContent>
                        {provedoresAtivos.map(p => (
                          <SelectItem key={p.id} value={p.id} className="text-xs">
                            {p.nome} ({p.modelo})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <Label htmlFor="ia-failover" className="text-xs">Failover automático se falhar</Label>
                    <Switch 
                      id="ia-failover" 
                      className="scale-75"
                      checked={permitirFailover} 
                      onCheckedChange={setPermitirFailover} 
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="border-2 border-dashed border-muted rounded-lg p-8 text-center space-y-2">
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                id="pdf-upload"
                onChange={handleFileChange}
              />
              <label htmlFor="pdf-upload" className="cursor-pointer block">
                <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm font-medium">Clique para selecionar o PDF</p>
                <p className="text-xs text-muted-foreground">Relatórios com tabelas de profissionais</p>
              </label>
              {file && (
                <div className="mt-4 p-2 bg-primary/5 rounded border border-primary/20 flex items-center justify-between">
                  <span className="text-xs font-mono truncate">{file.name}</span>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setFile(null)}>
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button disabled={!file} onClick={iniciarExtracao}>Processar com IA</Button>
            </DialogFooter>
          </div>
        )}

        {step === "processing" && (
          <div className="py-12 text-center space-y-4">
            <Loader2 className="h-12 w-12 animate-spin mx-auto text-primary" />
            <div>
              <p className="font-medium">Extraindo dados e consultando IA...</p>
              <p className="text-xs text-muted-foreground">Isso pode levar alguns segundos dependendo do tamanho do PDF.</p>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 p-3 rounded text-[10px] text-blue-700 space-y-1">
              <div className="flex gap-2 font-medium">
                <AlertCircle className="h-3 w-3 shrink-0" />
                Revisão Obrigatória: Os valores abaixo foram lidos por IA.
              </div>
              <p>Processado por: <span className="font-mono font-bold">{summary.modelo || "Automático"}</span></p>
            </div>

            <div className="max-h-[50vh] overflow-y-auto border rounded">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">Alt.</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>ID Lido</TableHead>
                    <TableHead>Profissional Sistema</TableHead>
                    <TableHead>Base</TableHead>
                    <TableHead>Bruto</TableHead>
                    <TableHead>Líquido</TableHead>
                    <TableHead>Horas Ex.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewData.map((item, idx) => (
                    <TableRow key={idx} className={item.status !== 'pronto' ? 'bg-muted/30' : ''}>
                      <TableCell>
                        <input 
                          type="checkbox" 
                          checked={item.selecionado} 
                          disabled={item.status === 'nao_encontrado'}
                          onChange={(e) => {
                            const newDate = [...previewData];
                            newDate[idx].selecionado = e.target.checked;
                            setPreviewData(newDate);
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        {item.status === 'pronto' && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                        {item.status === 'ambiguo' && <AlertCircle className="h-4 w-4 text-yellow-600" />}
                        {item.status === 'nao_encontrado' && <X className="h-4 w-4 text-red-600" />}
                      </TableCell>

                      <TableCell className="text-xs font-mono">{item.identificador}</TableCell>
                      <TableCell className="text-xs max-w-[150px] truncate">
                        {item.profissionalNome || <span className="text-red-500 italic">Não identificado</span>}
                      </TableCell>
                      <TableCell>
                        <Input 
                          type="number" 
                          className="h-7 text-xs w-20" 
                          value={item.salario_base || 0} 
                          onChange={(e) => {
                            const newDate = [...previewData];
                            newDate[idx].salario_base = parseFloat(e.target.value);
                            setPreviewData(newDate);
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Input 
                          type="number" 
                          className="h-7 text-xs w-20" 
                          value={item.salario_bruto || 0}
                          onChange={(e) => {
                            const newDate = [...previewData];
                            newDate[idx].salario_bruto = parseFloat(e.target.value);
                            setPreviewData(newDate);
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Input 
                          type="number" 
                          className="h-7 text-xs w-20" 
                          value={item.salario_liquido || 0}
                          onChange={(e) => {
                            const newDate = [...previewData];
                            newDate[idx].salario_liquido = parseFloat(e.target.value);
                            setPreviewData(newDate);
                          }}
                        />
                      </TableCell>
                      <TableCell>
                         <Input 
                          type="number" 
                          className="h-7 text-xs w-20" 
                          value={item.horas_extras || 0}
                          onChange={(e) => {
                            const newDate = [...previewData];
                            newDate[idx].horas_extras = parseFloat(e.target.value);
                            setPreviewData(newDate);
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={reset}>Recomeçar</Button>
              <Button disabled={loading} onClick={handleSave}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Confirmar e Salvar {previewData.filter(d => d.selecionado).length} itens
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "summary" && (
          <div className="py-8 text-center space-y-6">
            <div className={`${summary.falhas > 0 ? "bg-amber-100" : "bg-green-100"} h-16 w-16 rounded-full flex items-center justify-center mx-auto`}>
              {summary.falhas > 0 ? (
                <AlertCircle className="h-10 w-10 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-10 w-10 text-green-600" />
              )}
            </div>
            <div>
              <h3 className="text-lg font-semibold">
                {summary.falhas > 0 ? "Importação Parcial" : "Importação Concluída"}
              </h3>
              <div className="text-sm text-muted-foreground space-y-2 mt-2">
                <p>
                  Conferidos para salvar: {summary.conferidos}. Gravados no sistema:{" "}
                  {summary.atualizados}.
                  {summary.falhas > 0
                    ? ` Não gravados: ${summary.falhas} (fora do seu escopo ou registro inexistente).`
                    : ""}{" "}
                  Total extraído do PDF: {summary.total}.
                </p>
                <div className="p-2 bg-muted rounded-md text-[10px] font-mono">
                  IA: {summary.modelo}
                </div>
              </div>
            </div>
            <Button className="w-full" onClick={() => onOpenChange(false)}>Fechar</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
