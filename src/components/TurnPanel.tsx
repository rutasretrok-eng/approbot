import { useEffect, useState } from "react";

// Turno pago: el Arduino manda el estado y aquí se muestra la cuenta regresiva
export interface Turno {
  estado: "bloqueado" | "listo" | "jugando" | "libre";
  hasta: number;
}

export function TurnPanel({
  turno,
  minutos,
  onMinutos,
  connected,
  onSend,
}: {
  turno: Turno;
  minutos: number;
  onMinutos: (m: number) => void;
  connected: boolean;
  onSend: (cmd: string) => void;
}) {
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const resto = Math.max(0, Math.ceil((turno.hasta - ahora) / 1000));
  const reloj = `${Math.floor(resto / 60)}:${String(resto % 60).padStart(2, "0")}`;
  const texto =
    turno.estado === "jugando" ? reloj
    : turno.estado === "listo" ? "LISTO: tocá un botón"
    : turno.estado === "libre" ? "MODO LIBRE"
    : "BLOQUEADO";
  const boton =
    "min-h-[48px] rounded-xl text-sm font-semibold disabled:opacity-40";

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3">
      <div
        className={`text-center font-mono tabular-nums font-bold ${
          turno.estado === "jugando" ? "text-6xl" : "text-2xl"
        } ${turno.estado === "jugando" && resto <= 15 ? "text-red-500" : "text-slate-900 dark:text-zinc-100"}`}
      >
        {texto}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={!connected} onClick={() => onSend("CMD_TURNO")}
          className={`${boton} bg-emerald-600 text-white`}>
          {turno.estado === "listo" || turno.estado === "jugando" ? "Terminar turno" : "Habilitar turno"}
        </button>
        <button type="button" disabled={!connected} onClick={() => onSend("CMD_LIBRE")}
          className={`${boton} border border-slate-300 dark:border-zinc-800 text-slate-800 dark:text-zinc-200`}>
          {turno.estado === "libre" ? "Quitar libre" : "Modo libre"}
        </button>
      </div>
      <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
        Duración:
        {[3, 4, 5].map((m) => (
          <button key={m} type="button" onClick={() => onMinutos(m)}
            className={`min-h-[36px] px-3 rounded-lg font-semibold ${
              minutos === m ? "bg-emerald-600 text-white" : "border border-slate-300 dark:border-zinc-800"
            }`}>
            {m} min
          </button>
        ))}
      </div>
    </section>
  );
}
