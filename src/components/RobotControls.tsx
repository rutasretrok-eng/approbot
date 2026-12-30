// Panel para manejar el robot desde la app (órdenes CMD_ por Bluetooth)
const CARAS = ["Neutro", "Baile", "Enérgico", "Tímido", "Mareado", "Guiños", "Loco"];

const GRUPOS = [
  { titulo: "Caras", botones: CARAS.map((n, i) => ({ label: n, cmd: `CMD_CARA_${i}` })) },
  {
    titulo: "Acciones",
    botones: [
      { label: "Burbujas", cmd: "CMD_BURBUJAS" },
      { label: "Simón dice", cmd: "CMD_JUEGO" },
      { label: "Atrapa la luz", cmd: "CMD_ATRAPA" },
      { label: "Salir", cmd: "CMD_SALIR" },
      { label: "Efecto", cmd: "CMD_EFECTO" },
    ],
  },
  {
    titulo: "Efectos",
    botones: [1, 2, 3].map((n) => ({ label: `Efecto ${n}`, cmd: `CMD_FX_${n}` })),
  },
  {
    titulo: "Música",
    botones: [
      { label: "Música sí/no", cmd: "CMD_MUSICA" },
      { label: "Anterior", cmd: "CMD_ANTERIOR" },
      { label: "Siguiente", cmd: "CMD_SIGUIENTE" },
      { label: "Vol −", cmd: "CMD_VOL_MENOS" },
      { label: "Vol +", cmd: "CMD_VOL_MAS" },
    ],
  },
];

export function RobotControls({
  connected,
  talking,
  onStopTalk,
  onSend,
}: {
  connected: boolean;
  talking: boolean;
  onStopTalk: () => void;
  onSend: (cmd: string) => void;
}) {
  const press = (cmd: string) => {
    // Caras, juego y dormir cierran antes la charla (cuida tokens)
    if (talking && (cmd.startsWith("CMD_CARA") || cmd === "CMD_JUEGO" || cmd === "CMD_ATRAPA" || cmd === "CMD_SALIR")) {
      onStopTalk();
    }
    onSend(cmd);
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
        Control del robot {connected ? "" : "(conectá el Bluetooth)"}
      </h2>
      {GRUPOS.map((g) => (
        <div key={g.titulo} className="space-y-2">
          <div className="text-xs text-slate-500 dark:text-zinc-400">{g.titulo}</div>
          <div className="grid grid-cols-3 gap-2">
            {g.botones.map((b) => (
              <button
                key={b.cmd}
                type="button"
                disabled={!connected}
                onClick={() => press(b.cmd)}
                className="min-h-[48px] rounded-xl border border-slate-300 dark:border-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-200 active:bg-emerald-600 active:text-white disabled:opacity-40"
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
