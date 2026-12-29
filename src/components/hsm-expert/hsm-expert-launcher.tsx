import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDraggable } from "@/hooks/use-draggable";

const Painel = lazy(() => import("./hsm-expert-panel"));

/**
 * Botão flutuante do HSM Expert. O painel só entra no bundle quando o usuário
 * abre a IA (lazy loading), preservando o desempenho inicial do ERP.
 * O botão pode ser arrastado para qualquer canto da tela.
 *
 * Em telas menores (< lg, ex.: tablet em pé e celular) o botão nasce
 * recolhido: encostado na borda lateral, semitransparente e acima da faixa
 * inferior onde ficam barras de ações/paginação das grades, para não cobrir
 * conteúdo nem botões da tela. O primeiro toque apenas expande o botão
 * (mostra o rótulo); o segundo toque abre o painel. Ele volta a recolher
 * sozinho ao rolar a tela, após alguns segundos expandido sem uso e ao
 * fechar o painel. Em telas grandes o comportamento é o de sempre: um
 * clique abre o painel direto.
 */
export function HsmExpertLauncher() {
  const [aberto, setAberto] = useState(false);
  const [montado, setMontado] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const moveu = useRef(false);
  const origem = useRef<{ x: number; y: number } | null>(null);


  // Expandido sem uso recolhe sozinho depois de 4s.
  useEffect(() => {
    if (!expandido || aberto) return;
    const t = window.setTimeout(() => setExpandido(false), 4000);
    return () => window.clearTimeout(t);
  }, [expandido, aberto]);

  // Rolando a grade, o botão recolhe para não ficar sobre as linhas/ações.
  // capture: true também percebe a rolagem interna das grades.
  useEffect(() => {
    const recolher = () => setExpandido((e) => (e ? false : e));
    window.addEventListener("scroll", recolher, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", recolher, { capture: true });
  }, []);

  const recolhido = !expandido && !aberto;

  const abrir = () => {
    if (moveu.current) return; // arrastar não deve abrir o painel
    if (recolhido) {
      // Primeiro toque/clique só expande; o próximo abre o painel.
      setExpandido(true);
      return;
    }
    setMontado(true);
    setAberto(true);
    setExpandido(false);
  };

  const drag = useDraggable({
    // Posição salva separada por tamanho de tela: a posição arrastada no
    // desktop não pode cair sobre a grade no tablet/celular, e vice-versa.
    chave: "hsm-expert-botao-pos-v2",
    ignorarControles: false,
    inicial: (tamanho, janela) => ({
      // Encostado na borda direita e 84px acima do rodapé em qualquer
      // tela: fora da faixa de barras de ações/paginação e da área
      // segura inferior, sem cobrir Enviar nem a última linha da grade.
      x: janela.largura - tamanho.largura - 8,
      y: janela.altura - tamanho.altura - 84,
    }),
  });

  // Recolhido encosta na borda mais próxima; expandido com rótulo cresce
  // para dentro da tela (para a esquerda quando está do lado direito),
  // nunca para fora da área visível.
  const ladoEsquerdo = drag.pos !== null && drag.pos.x < 48;
  const expandirParaEsquerda = expandido && !ladoEsquerdo;

  return (
    <>
      <div
        ref={drag.elementoRef}
        style={drag.style}
        {...drag.handleProps}
        onPointerDown={(e) => {
          moveu.current = false;
          origem.current = { x: e.clientX, y: e.clientY };
          drag.handleProps.onPointerDown(e);
        }}
        onPointerMove={(e) => {
          const o = origem.current;
          if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 5) moveu.current = true;
          drag.handleProps.onPointerMove(e);
        }}
        className={cn(
          "fixed z-40 touch-none",
          drag.arrastando ? "cursor-grabbing" : "cursor-grab",
          aberto && "pointer-events-none opacity-0",
        )}
      >
        <button
          type="button"
          aria-label={recolhido ? "Expandir botão HSM Expert" : "Abrir HSM Expert"}
          aria-expanded={expandido}
          title={recolhido ? "Toque para expandir" : "Arraste para reposicionar"}
          onClick={abrir}
          onFocus={(e) => {
            // Teclado/leitor de tela: focar já expande, sem toque extra.
            // Só focus-visible: o foco do toque não pode expandir antes do
            // clique, senão o primeiro toque abriria o painel direto.
            if (e.currentTarget.matches(":focus-visible")) {
              setExpandido(true);
            }
          }}
          className={cn(
            "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-primary/20 bg-primary px-3 py-2.5 text-primary-foreground opacity-90 shadow-lg transition-all duration-300",
            "hover:opacity-100 hover:shadow-xl focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            // Recolhido: 40% para fora da borda e semitransparente, deixando
            // ver e tocar o conteúdo atrás; continua tocável para expandir.
            recolhido &&
              !drag.arrastando &&
              (ladoEsquerdo
                ? "-translate-x-[40%] opacity-60 shadow-md"
                : "translate-x-[40%] opacity-60 shadow-md"),
            // Expandido: volta para dentro da tela com o rótulo visível.
            expandirParaEsquerda && "-translate-x-[calc(100%-2.75rem)] opacity-100",
            expandido && "opacity-100",
          )}
        >
          <Bot className="size-5 shrink-0" />
          <span
            className={cn(
              "text-sm font-medium whitespace-nowrap",
              expandido ? "inline" : "hidden",
            )}
          >
            HSM Expert
          </span>
        </button>
      </div>

      {montado ? (
        <Suspense fallback={null}>
          <Painel
            aberto={aberto}
            onFechar={() => {
              setAberto(false);
              setExpandido(false); // fecha o painel já recolhido na tela pequena
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
