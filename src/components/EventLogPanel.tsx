import { Trash2 } from "lucide-react";
import { useState } from "react";
import { EventLogEntry, LogCategory } from "../types/robot";

interface EventLogPanelProps {
  logs: EventLogEntry[];
  onClear: () => void;
}

const FILTER_OPTIONS: Array<{ id: "ALL" | LogCategory; label: string }> = [
  { id: "ALL", label: "Todos" },
  { id: "BLE_RX", label: "BLE RX" },
  { id: "BLE_TX", label: "BLE TX" },
  { id: "CAM", label: "Cámara" },
  { id: "GEMINI", label: "Gemini" },
];

export function EventLogPanel({ logs, onClear }: EventLogPanelProps) {
  const [filter, setFilter] = useState<"ALL" | LogCategory>("ALL");

  const visibleLogs =
    filter === "ALL" ? logs : logs.filter((entry) => entry.category === filter);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-col min-h-[360px] lg:max-h-[540px]">
      <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
            Registro de eventos y BLE
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums mt-0.5">
            {visibleLogs.length} {visibleLogs.length === 1 ? "evento" : "eventos"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Limpiar
        </button>
      </div>

      <div className="px-4 py-2.5 border-b border-slate-100 dark:border-zinc-900 flex items-center gap-1 overflow-x-auto">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setFilter(opt.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === opt.id
                ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-900">
        {visibleLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-500">
            Sin eventos registrados todavía. Probá conectar el HM-10 o tocar &ldquo;Habla conmigo&rdquo;.
          </div>
        ) : (
          visibleLogs.map((entry) => {
            const levelColor =
              entry.level === "error"
                ? "text-red-600 dark:text-red-400"
                : entry.level === "warn"
                  ? "text-amber-600 dark:text-amber-400"
                  : entry.level === "success"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-700 dark:text-zinc-200";

            const catColor =
              entry.category === "BLE_TX"
                ? "text-amber-600 dark:text-amber-400"
                : entry.category === "BLE_RX"
                  ? "text-sky-600 dark:text-sky-400"
                  : entry.category === "CAM"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : entry.category === "GEMINI"
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-slate-500 dark:text-zinc-400";

            return (
              <div
                key={entry.id}
                className="px-4 py-2.5 flex items-baseline gap-3 text-xs font-mono"
              >
                <span className="text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                  {entry.timestamp}
                </span>
                <span className={`font-semibold w-14 shrink-0 ${catColor}`}>
                  {entry.category}
                </span>
                <span className={`break-words leading-relaxed ${levelColor}`}>
                  {entry.message}
                </span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
