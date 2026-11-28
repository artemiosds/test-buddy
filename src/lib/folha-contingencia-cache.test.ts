import { describe, expect, it } from "vitest";
import { chaveContingencia, lerContingencia, registrarContingencia, confirmarContingencia, avaliarRecuperacao, descartarContingencia } from "./folha-contingencia-cache";
function criarStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k,v); }, removeItem: (k: string) => { map.delete(k); } };
}
const base = { usuario:"u", secretaria:"s", tipo:"contratados" as const, competencia:"c", unidade:"a", setores:["b","a"] };
const chave = chaveContingencia(base)!;
const mudanca = { profissionalId:"p", campo:"he_50", anterior:"0", valor:"12" };
describe("contingência de frequência", () => {
  it("isola usuário, vínculo e escopo e não grava visão global", () => {
    expect(chaveContingencia({...base, setores:["a","b"]})).toBe(chave);
    expect(chaveContingencia({...base, usuario:"v"})).not.toBe(chave);
    expect(chaveContingencia({...base, unidade:"__all__"})).toBeNull();
  });
  it("recupera o rascunho e preserva edição mais recente durante confirmação", () => {
    const s=criarStorage();
    expect(registrarContingencia(chave,[mudanca],s)).toBe(true);
    const snapshot=lerContingencia(chave,s);
    registrarContingencia(chave,[{...mudanca,valor:"15"}],s);
    confirmarContingencia(chave,snapshot,[{profissional_id:"p",he_50:"12"}],s);
    expect(lerContingencia(chave,s)).toMatchObject([{valor:"15",anterior:"12"}]);
    confirmarContingencia(chave,lerContingencia(chave,s),[{profissional_id:"p",he_50:"15"}],s);
    expect(s.getItem(chave)).toBeNull();
  });
  it("não remove rascunho não confirmado nem gravação de outro usuário", () => {
    const s=criarStorage();
    registrarContingencia(chave,[mudanca],s);
    confirmarContingencia(chave,lerContingencia(chave,s),[{profissional_id:"p",he_50:"9"}],s);
    expect(lerContingencia(chave,s)).toHaveLength(1);
    descartarContingencia(chave,[],s);
    expect(lerContingencia(chave,s)).toHaveLength(1);
  });
  it("não restaura folha final, campo modificado ou timestamp mais recente", () => {
    const s=criarStorage();
    registrarContingencia(chave,[mudanca],s);
    const a=lerContingencia(chave,s);
    const campos=new Set(["he_50"]);
    expect(avaliarRecuperacao(a,new Map([["p",{linha:{he_50:"0"},editavel:true}]]),campos).restauraveis).toHaveLength(1);
    expect(avaliarRecuperacao(a,new Map([["p",{linha:{he_50:"0"},editavel:false}]]),campos).conflitos).toHaveLength(1);
    expect(avaliarRecuperacao(a,new Map([["p",{linha:{he_50:"3"},editavel:true}]]),campos).conflitos).toHaveLength(1);
    expect(avaliarRecuperacao(a,new Map([["p",{linha:{he_50:"0",updated_at:new Date(Date.now()+1000).toISOString()},editavel:true}]]),campos).conflitos).toHaveLength(1);
    expect(avaliarRecuperacao(a,new Map([["p",{linha:{he_50:"12"},editavel:true}]]),campos).confirmadas).toHaveLength(1);
  });
  it("trata conteúdo inválido, expiração e armazenamento indisponível sem quebrar a grade", () => {
    const s=criarStorage();
    s.setItem(chave,"{");
    expect(lerContingencia(chave,s)).toEqual([]);
    registrarContingencia(chave,[mudanca],s,100);
    expect(lerContingencia(chave,s,8*24*60*60*1000)).toEqual([]);
    expect(registrarContingencia(chave,[mudanca],null)).toBe(false);
  });
});
