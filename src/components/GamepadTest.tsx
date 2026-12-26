import { useEffect, useState } from "react";

// Pantalla de prueba: muestra qué envía cada botón del mando
const ZONA_MUERTA = 0.5;

export function GamepadTest() {
  const [nombre, setNombre] = useState("");
  const [activo, setActivo] = useState("");
  const [historial, setHistorial] = useState<string[]>([]);

  useEffect(() => {
    let id = 0;
    let previo = new Set<string>();
    const anotar = (t: string) => setHistorial((h) => [t, ...h].slice(0, 12));

    const leer = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const ahora = new Set<string>();
      let name = "";
      for (const pad of pads) {
        if (!pad) continue;
        name = `${pad.id} (mapeo: ${pad.mapping || "no estándar"})`;
        pad.buttons.forEach((b, i) => {
          if (b.pressed) ahora.add(`Botón ${i}`);
        });
        pad.axes.forEach((v, i) => {
          if (Math.abs(v) > ZONA_MUERTA) ahora.add(`Eje ${i} ${v > 0 ? "+" : "−"}`);
        });
      }
      ahora.forEach((t) => {
        if (!previo.has(t)) anotar(t);
      });
      previo = ahora;
      setNombre(name);
      setActivo(Array.from(ahora).join(", "));
      id = window.requestAnimationFrame(leer);
    };
    id = window.requestAnimationFrame(leer);

    // Algunos mandos funcionan como teclado
    const tecla = (e: KeyboardEvent) => anotar(`Tecla ${e.key} (${e.code || e.keyCode})`);
    window.addEventListener("keydown", tecla);

    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener("keydown", tecla);
    };
  }, []);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-2 text-sm text-slate-800 dark:text-zinc-200">
      <h2 className="font-display text-sm font-semibold">Prueba del mando</h2>
      <div className="text-xs text-slate-500 dark:text-zinc-400">
        {nombre || "Tocá un botón del mando para detectarlo"}
      </div>
      <div className="min-h-[28px] text-lg font-bold text-emerald-600">{activo}</div>
      <ol className="font-mono text-xs space-y-1">
        {historial.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ol>
    </section>
  );
}
