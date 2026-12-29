import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { MOTIVOS_DEVOLUCAO, montarTextoDevolucao } from "@/lib/devolucao-guiada";

/**
 * Campos da devolução guiada, iguais na Central de Aprovações e no detalhe
 * da folha: quem devolve escolhe o(s) motivo(s), escreve o detalhe
 * (profissionais/campos) e vê exatamente o texto que a unidade receberá
 * onde ela corrige a folha. A gravação continua no campo `observacoes`
 * da decisão já existente — nenhum dado novo é criado aqui.
 */
export function DevolucaoGuiadaFields({
  motivos,
  onMotivos,
  detalhe,
  onDetalhe,
  disabled,
}: {
  motivos: string[];
  onMotivos: (motivos: string[]) => void;
  detalhe: string;
  onDetalhe: (detalhe: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          Motivo da devolução (obrigatório — escolha um ou mais)
        </legend>
        <p className="text-xs text-muted-foreground">
          A unidade recebe o motivo escolhido, o que corrigir e o seu detalhe,
          na tela em que ela corrige a folha.
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {MOTIVOS_DEVOLUCAO.map((motivo) => {
            const marcado = motivos.includes(motivo.id);
            return (
              <label
                key={motivo.id}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                  marcado
                    ? "border-amber-500/50 bg-amber-500/[0.08] font-medium text-foreground"
                    : "border-border/60 bg-background text-muted-foreground"
                }`}
              >
                <Checkbox
                  checked={marcado}
                  disabled={disabled}
                  aria-label={motivo.rotulo}
                  onCheckedChange={(checked) =>
                    onMotivos(
                      checked
                        ? [...motivos, motivo.id]
                        : motivos.filter((id) => id !== motivo.id),
                    )
                  }
                />
                <span>{motivo.rotulo}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Detalhe — profissionais/campos a corrigir (obrigatório)
        </label>
        <Textarea
          rows={4}
          disabled={disabled}
          value={detalhe}
          onChange={(e) => onDetalhe(e.target.value)}
          placeholder="Ex.: Maria Silva — dias 22, conferir escala; João Souza — anexar atestado de 10/12."
          className="min-h-24 resize-y rounded-xl bg-background"
        />
        {motivos.length > 0 && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2">
            <p className="text-[11px] font-semibold text-foreground">
              Texto que a unidade receberá onde corrige a folha:
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {montarTextoDevolucao(motivos, detalhe)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
export default DevolucaoGuiadaFields;
