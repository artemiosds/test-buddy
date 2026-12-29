import { Briefcase, User, UserCheck } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

const tabs = [
  { value: "pessoais", step: "01", label: "Dados Pessoais", description: "Identificação e endereço", Icon: User },
  { value: "vinculo", step: "02", label: "Vínculo e Lotação", description: "Informações funcionais", Icon: Briefcase },
  { value: "profissional", step: "03", label: "Profissionais e Conselhos", description: "Registros e observações", Icon: UserCheck },
] as const;

export function ProfessionalFormTabsList() {
  return (
    <TabsList aria-label="Etapas do cadastro do profissional" className="grid h-auto w-full grid-cols-1 gap-2 rounded-2xl bg-muted/50 p-2 sm:grid-cols-3">
      {tabs.map(({ value, step, label, description, Icon }) => (
        <TabsTrigger
          key={value}
          value={value}
          className="group flex h-auto min-h-[76px] w-full min-w-0 items-center justify-start gap-3 whitespace-normal rounded-xl border border-transparent px-3 py-3 text-left text-foreground/70 shadow-none transition-colors hover:bg-background/70 data-[state=active]:border-primary/20 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
        >
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors group-data-[state=active]:bg-primary/10 group-data-[state=active]:text-primary">
            <Icon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-[10px] font-bold tracking-wider text-muted-foreground">{step}</span>
              <span className="truncate">{label}</span>
            </span>
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{description}</span>
          </span>
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
