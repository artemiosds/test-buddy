import { describe, expect, it } from "vitest";
import { calcularIndicadoresCicloRetificacao } from "@/lib/retificacao-indicadores";
import type { FolhaIndicadorRetificacao, EventoIndicadorRetificacao } from "@/lib/retificacao-indicadores";
const sheets: FolhaIndicadorRetificacao[] = [
 {id:"f1",unidadeId:"u1",unidadeNome:"Unidade A",setorNome:"Enfermagem",etapa:"retificacao_concluida"},
 {id:"f2",unidadeId:"u1",unidadeNome:"Unidade A",setorNome:"Enfermagem",etapa:"aguardando_correcao"},
 {id:"f3",unidadeId:"u2",unidadeNome:"Unidade B",setorNome:"Recepção",etapa:"reenviada_aguardando_rh"},
 {id:"f4",unidadeId:"u2",unidadeNome:"Unidade B",etapa:"nova_devolucao"},
];
const events: EventoIndicadorRetificacao[] = [
 {frequencia_id:"f1",status_novo:"devolvida",created_at:"2026-12-01T00:00:00Z"},
 {frequencia_id:"f1",status_novo:"enviada",created_at:"2026-12-03T00:00:00Z"},
 {frequencia_id:"f1",status_novo:"devolvida",created_at:"2026-12-04T00:00:00Z"},
 {frequencia_id:"f1",status_novo:"enviada",created_at:"2026-12-08T00:00:00Z"},
 {frequencia_id:"f2",status_novo:"com_pendencias",created_at:"2026-12-10T00:00:00Z"},
 {frequencia_id:"f3",status_novo:"devolvida",created_at:"2026-12-12T00:00:00Z"},
 {frequencia_id:"f3",status_novo:"em_analise",created_at:"2026-12-13T00:00:00Z"},
 {frequencia_id:"f4",status_novo:"devolvida",created_at:"data-invalida"},
];
describe("indicadores do ciclo de retificações",()=>{
 it("pareia devoluções ao próximo reenvio e calcula média/mediana",()=>{
  const r=calcularIndicadoresCicloRetificacao(sheets,events);
  expect(r.folhasDevolvidas).toBe(4); expect(r.folhasReenviadas).toBe(2);
  expect(r.aguardandoReenvio).toBe(2); expect(r.mediaDias).toBeCloseTo(7 / 3); expect(r.medianaDias).toBe(2);
 });
 it("agrupa folhas físicas sem duplicidade por unidade e setor",()=>{
  const r=calcularIndicadoresCicloRetificacao(sheets,events);
  expect(r.unidades).toEqual([{nome:"Unidade A",folhas:2},{nome:"Unidade B",folhas:2}]);
  expect(r.setores).toEqual([{nome:"Enfermagem",folhas:2},{nome:"Recepção",folhas:1},{nome:"Sem setor",folhas:1}]);
 });
 it("exclui ciclos incompletos e timestamps inválidos das durações",()=>{
  const r=calcularIndicadoresCicloRetificacao([sheets[1],sheets[3]],[
   {frequencia_id:"f2",status_novo:"devolvida",created_at:"2026-12-10T00:00:00Z"},
   {frequencia_id:"f2",status_novo:"enviada",created_at:"data-invalida"},
   {frequencia_id:"f4",status_novo:"devolvida",created_at:"data-invalida"},
  ]);
  expect(r.mediaDias).toBeNull(); expect(r.medianaDias).toBeNull(); expect(r.aguardandoReenvio).toBe(2);
 });
 it("ignora eventos de folhas fora do conjunto escopado",()=>{
  const r=calcularIndicadoresCicloRetificacao([sheets[0]],[{frequencia_id:"fora",status_novo:"devolvida",created_at:"2026-12-01"}]);
  expect(r.folhasDevolvidas).toBe(0); expect(r.unidades).toEqual([]);
 });
});
