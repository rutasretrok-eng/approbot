import { useEffect, useRef, useState } from "react";

// Limite de duracion de la charla, para cuidar los tokens
const STORAGE_KEY = "rastabotiMaxCharlaSec";

export function SessionTimer({ state, onExpire }: { state: string; onExpire: () => void }) {
  const active = state !== "ESPERA" && state !== "PAUSA";
  const [maxSec, setMaxSec] = useState<number>(
    () => Number(window.localStorage.getItem(STORAGE_KEY)) || 90
  );
  const [elapsed, setElapsed] = useState(0);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  // Cuenta desde que empieza la charla y se reinicia al volver a espera
  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [active]);

  useEffect(() => {
    if (active && elapsed >= maxSec) expireRef.current();
  }, [active, elapsed, maxSec]);

  const remaining = Math.max(0, maxSec - elapsed);
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div className="pt-3 space-y-2">
      <div
        className={`text-center font-mono tabular-nums text-4xl font-bold ${
          active && remaining <= 10 ? "text-red-500" : "text-slate-800 dark:text-zinc-100"
        }`}
      >
        {clock(active ? remaining : maxSec)}
      </div>
      <label className="block text-xs text-slate-500 dark:text-zinc-400">
        Máximo por charla: {maxSec} s
        <input
          type="range"
          min={30}
          max={300}
          step={10}
          value={maxSec}
          onChange={(e) => {
            const v = Number(e.target.value);
            setMaxSec(v);
            window.localStorage.setItem(STORAGE_KEY, String(v));
          }}
          className="w-full"
        />
      </label>
    </div>
  );
}
