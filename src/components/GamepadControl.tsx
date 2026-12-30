import { useEffect, useRef, useState } from "react";

// Control del robot con un mando Bluetooth. Cada botón se asigna desde la app.
const ACCIONES = [
  { id: "CMD_TURNO", label: "Turno: habilitar / terminar", def: -1 },
  { id: "CMD_LIBRE", label: "Modo libre (sí/no)", def: -1 },
  { id: "hablar", label: "Hablar (sí/no)", def: 0 },
  { id: "CMD_BURBUJAS", label: "Burbujas (sí/no)", def: 1 },
  { id: "CMD_JUEGO", label: "Simón dice (sí/no)", def: 3 },
  { id: "CMD_ATRAPA", label: "Atrapa la luz (sí/no)", def: -1 },
  { id: "CMD_SALIR", label: "Salir de todo", def: 4 },
  { id: "CMD_MUSICA", label: "Música (sí/no)", def: -1 },
  { id: "CMD_EFECTO", label: "Efecto (va rotando)", def: -1 },
  { id: "CMD_FX_1", label: "Efecto 1", def: -1 },
  { id: "CMD_FX_2", label: "Efecto 2", def: -1 },
  { id: "CMD_FX_3", label: "Efecto 3", def: -1 },
  { id: "CMD_CARA_ANT", label: "Cara anterior", def: -1 },
  { id: "CMD_CARA_SIG", label: "Cara siguiente", def: -1 },
  { id: "CMD_VOL_MAS", label: "Subir volumen", def: 12 },
  { id: "CMD_VOL_MENOS", label: "Bajar volumen", def: 13 },
  { id: "CMD_ANTERIOR", label: "Tema anterior", def: 14 },
  { id: "CMD_SIGUIENTE", label: "Tema siguiente", def: 15 },
];
const KEY = "rastabotiMando";

function cargar(): Record<string, number> {
  const base = Object.fromEntries(ACCIONES.map((a) => [a.id, a.def]));
  try {
    return { ...base, ...JSON.parse(window.localStorage.getItem(KEY) || "{}") };
  } catch {
    return base;
  }
}

export function GamepadControl({
  talking,
  onTalk,
  onStopTalk,
  onSend,
}: {
  talking: boolean;
  onTalk: () => void;
  onStopTalk: () => void;
  onSend: (cmd: string) => void;
}) {
  const [mapa, setMapa] = useState<Record<string, number>>(cargar);
  const [esperando, setEsperando] = useState("");
  const [nombre, setNombre] = useState("");
  const [ultimo, setUltimo] = useState("");
  const datos = useRef({ mapa, esperando, talking, onTalk, onStopTalk, onSend });
  datos.current = { mapa, esperando, talking, onTalk, onStopTalk, onSend };

  const pulsar = (boton: number) => {
    const d = datos.current;
    setUltimo(`Botón ${boton}`);
    if (d.esperando) {
      // Asignar: el botón se quita de la acción que lo tenía
      const nuevo = { ...d.mapa };
      for (const k of Object.keys(nuevo)) if (nuevo[k] === boton) nuevo[k] = -1;
      nuevo[d.esperando] = boton;
      window.localStorage.setItem(KEY, JSON.stringify(nuevo));
      setMapa(nuevo);
      setEsperando("");
      return;
    }
    const accion = ACCIONES.find((a) => d.mapa[a.id] === boton)?.id;
    if (!accion) return;
    if (accion === "hablar") {
      d.onTalk();
      return;
    }
    if (d.talking && (accion.startsWith("CMD_CARA") || accion === "CMD_JUEGO" || accion === "CMD_ATRAPA" || accion === "CMD_SALIR")) {
      d.onStopTalk();
    }
    d.onSend(accion);
  };

  useEffect(() => {
    let id = 0;
    let previo: boolean[] | null = null;
    const leer = () => {
      const pad = Array.from(navigator.getGamepads?.() ?? []).find(Boolean);
      if (pad) {
        const ahora = pad.buttons.map((b) => b.pressed);
        // Solo cuenta el momento de apretar, no un botón que quede pegado
        if (previo) {
          ahora.forEach((p, i) => {
            if (p && !previo![i]) pulsar(i);
          });
        }
        previo = ahora;
        setNombre(pad.id);
      } else {
        previo = null;
        setNombre("");
      }
      id = window.requestAnimationFrame(leer);
    };
    id = window.requestAnimationFrame(leer);
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-3 text-slate-800 dark:text-zinc-200">
      <h2 className="font-display text-sm font-semibold">Mando</h2>
      <div className="text-xs text-slate-500 dark:text-zinc-400">
        {nombre || "Tocá un botón del mando para detectarlo"}
        {ultimo && ` · ${ultimo}`}
      </div>
      {ACCIONES.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => setEsperando(a.id)}
          className={`w-full min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center justify-between ${
            esperando === a.id ? "bg-emerald-600 text-white" : "border border-slate-300 dark:border-zinc-800"
          }`}
        >
          <span>{a.label}</span>
          <span>
            {esperando === a.id ? "Apretá en el mando…" : mapa[a.id] >= 0 ? `Botón ${mapa[a.id]}` : "Sin asignar"}
          </span>
        </button>
      ))}
    </section>
  );
}
