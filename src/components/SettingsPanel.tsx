import { useState } from "react";
import { ProfileBar } from "./ProfileBar";
import { EffectsLibrary } from "./EffectsLibrary";
import { RotateCcw, Check } from "lucide-react";
import { Dispatch, SetStateAction } from "react";
import {
  DEFAULT_SYSTEM_INSTRUCTION,
  RobotConfig,
  VOICE_OPTIONS,
} from "../types/robot";

interface SettingsPanelProps {
  config: RobotConfig;
  setConfig: Dispatch<SetStateAction<RobotConfig>>;
  onApplyPersonality: () => void;
  lowPowerDark: boolean;
  onToggleLowPower: () => void;
}

export function SettingsPanel({
  config,
  setConfig,
  onApplyPersonality,
  lowPowerDark,
  onToggleLowPower,
}: SettingsPanelProps) {
  const [applied, setApplied] = useState(false); // aviso visual del botón
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
            Personalidad y tiempos
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Ajustes de ahorro energético, cámara y voz del robot
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleLowPower}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            lowPowerDark
              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
              : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
          }`}
        >
          {lowPowerDark ? "Pantalla OLED oscura" : "Pantalla clara"}
        </button>
      </div>

      <ProfileBar config={config} setConfig={setConfig} />
      <EffectsLibrary config={config} setConfig={setConfig} />

      {/* System Instruction */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="system-instruction-input"
            className="text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Personalidad / System Instruction
          </label>
          <button
            type="button"
            onClick={() =>
              setConfig((prev) => ({
                ...prev,
                systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
              }))
            }
            className="text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 inline-flex items-center gap-1 py-1 px-2 rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Restaurar
          </button>
        </div>
        <textarea
          id="system-instruction-input"
          rows={4}
          value={config.systemInstruction}
          onChange={(e) =>
            setConfig((prev) => ({ ...prev, systemInstruction: e.target.value }))
          }
          className="w-full rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-y"
          placeholder="Describí cómo habla PapaiRobot..."
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              onApplyPersonality();
              setApplied(true);
              window.setTimeout(() => setApplied(false), 2500);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold ${applied ? "bg-emerald-600 text-white" : "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"} hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer`}
          >
            <Check className="w-3.5 h-3.5" />
            {applied ? "¡Aplicada y guardada!" : "Aplicar personalidad"}
          </button>
        </div>
      </div>

      {/* Timeouts */}
      <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="silence-timeout"
              className="font-medium text-slate-700 dark:text-zinc-300"
            >
              Espera inicial sin voz
            </label>
            <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
              {config.silenceTimeoutSec} s
            </span>
          </div>
          <input
            id="silence-timeout"
            type="range"
            min={3}
            max={20}
            step={1}
            value={config.silenceTimeoutSec}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                silenceTimeoutSec: Number(e.target.value),
              }))
            }
            className="w-full accent-amber-500 cursor-pointer"
          />
          <p className="text-[11px] text-slate-500 dark:text-zinc-500">
            Cierra el turno si nadie habla tras iniciar.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="continuation-timeout"
              className="font-medium text-slate-700 dark:text-zinc-300"
            >
              Ventana de continuación
            </label>
            <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
              {config.continuationWindowSec} s
            </span>
          </div>
          <input
            id="continuation-timeout"
            type="range"
            min={2}
            max={15}
            step={1}
            value={config.continuationWindowSec}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                continuationWindowSec: Number(e.target.value),
              }))
            }
            className="w-full accent-amber-500 cursor-pointer"
          />
          <p className="text-[11px] text-slate-500 dark:text-zinc-500">
            Si responden en este tiempo, toma otra foto fresca.
          </p>
        </div>
      </div>

      {/* Camera, Voice & Echo Safety */}
      <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
            Cámara del celular
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({ ...prev, facingMode: "user" }))
              }
              className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                config.facingMode === "user"
                  ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-sm"
                  : "text-slate-600 dark:text-zinc-400"
              }`}
            >
              Frontal
            </button>
            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({ ...prev, facingMode: "environment" }))
              }
              className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                config.facingMode === "environment"
                  ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-sm"
                  : "text-slate-600 dark:text-zinc-400"
              }`}
            >
              Trasera
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="voice-select"
            className="text-xs font-medium text-slate-700 dark:text-zinc-300 block"
          >
            Voz de Gemini Live
          </label>
          <select
            id="voice-select"
            value={config.voiceName}
            onChange={(e) =>
              setConfig((prev) => ({ ...prev, voiceName: e.target.value }))
            }
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black px-3 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="pt-2 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-800 dark:text-zinc-200">
            Silenciar micrófono mientras habla el robot
          </p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-500">
            Evita eco en parlantes cercanos al teléfono; BTN_TALK corta igual.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.muteMicWhileSpeaking}
          onClick={() =>
            setConfig((prev) => ({
              ...prev,
              muteMicWhileSpeaking: !prev.muteMicWhileSpeaking,
            }))
          }
          className={`min-h-[44px] min-w-[64px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            config.muteMicWhileSpeaking
              ? "bg-emerald-600 text-white"
              : "bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300"
          }`}
        >
          {config.muteMicWhileSpeaking ? "Sí" : "No"}
        </button>
      </div>
    </section>
  );
}
