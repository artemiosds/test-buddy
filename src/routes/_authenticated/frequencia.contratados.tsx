import { createFileRoute } from "@tanstack/react-router";
import { FrequenciasContratadosPage } from "@/components/frequencias/frequencias-contratados-page";
import { frequencyWorkspaceSearchSchema } from "@/lib/frequency-workspace";

const SearchSchema = frequencyWorkspaceSearchSchema;

export const Route = createFileRoute("/_authenticated/frequencia/contratados")({ 
  head: () => ({ meta: [
    { title: "Folha de Contratados | Gestão Saúde Oriximiná" },
    { name: "description", content: "Frequência e folha dos profissionais contratados da SMS Oriximiná." },
    { property: "og:title", content: "Folha de Contratados | Gestão Saúde Oriximiná" },
    { property: "og:description", content: "Frequência e folha dos profissionais contratados da SMS Oriximiná." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (search) => SearchSchema.parse(search),
  component: FrequenciasContratadosPage,
});
