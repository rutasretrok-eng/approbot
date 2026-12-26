import {
  Bluetooth,
  BluetoothConnected,
  Camera,
  Mic,
  MicOff,
  PauseCircle,
  Power,
  Radio,
  Square,
  Volume2,
  AlertTriangle,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { EventLogPanel } from "./components/EventLogPanel";
import { RobotFace } from "./components/RobotFace";
import { SettingsPanel } from "./components/SettingsPanel";
import { SessionTimer } from "./components/SessionTimer";
import { useRastabotiController } from "./hooks/useRastabotiController";
import { RobotState } from "./types/robot";

type MobileTab = "consola" | "registro" | "ajustes";

const STATE_META: Record<
  RobotState,
  {
    title: string;
    subtitle: string;
    borderClass: string;
    titleClass: string;
  }
> = {
  ESPERA: {
    title: "MODO ESPERA",
    subtitle: "Micrófono y cámara apagados. Listo para recibir BTN_TALK o toque en pantalla.",
    borderClass: "border-slate-200 dark:border-zinc-800",
    titleClass: "text-slate-900 dark:text-zinc-100",
  },
  CAPTURANDO: {
    title: "CAPTURANDO FOTO",
    subtitle: "Tomando 1 foto puntual para actualizar la escena y apagando cámara de inmediato.",
    borderClass: "border-sky-400/60 dark:border-sky-500/50",
    titleClass: "text-sky-600 dark:text-sky-400",
  },
  ESCUCHANDO: {
    title: "ESCUCHANDO",
    subtitle: "Micrófono abierto (sin mantener apretado). Cámara apagada.",
    borderClass: "border-emerald-500/60 dark:border-emerald-500/50",
    titleClass: "text-emerald-600 dark:text-emerald-400",
  },
  HABLANDO: {
    title: "HABLANDO",
    subtitle: "Reproduciendo respuesta de voz · Arduino sincronizado con SPEAK_ON.",
    borderClass: "border-amber-500/70 dark:border-amber-500/60",
    titleClass: "text-amber-600 dark:text-amber-400",
  },
  CONTINUACION: {
    title: "VENTANA DE CONTINUACIÓN",
    subtitle: "Si volvés a hablar ahora, se tomará otra foto fresca para el nuevo turno.",
    borderClass: "border-emerald-400/50 dark:border-emerald-600/50",
    titleClass: "text-emerald-600 dark:text-emerald-300",
  },
  PAUSA: {
    title: "PAUSA · SIMÓN DICE",
    subtitle: "Modo juego activo (MODE_SIMON). Micrófono y cámara apagados hasta MODE_IDLE o BTN_TALK.",
    borderClass: "border-purple-500/60 dark:border-purple-500/50",
    titleClass: "text-purple-600 dark:text-purple-400",
  },
};

export default function App() {
  const [lowPowerDark, setLowPowerDark] = useState<boolean>(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>("consola");

  const {
    robotState,
    bleState,
    bleDeviceName,
    photoCount,
    lastPhoto,
    logs,
    transcripts,
    micLevel,
    countdownSec,
    cameraBusy,
    liveConnected,
    errorBanner,
    config,
    setConfig,
    setErrorBanner,
    connectBle,
    handleBtnTalk,
    handleModeSimon,
    handleModeIdle,
    goToStandby,
    triggerManualPhoto,
    applySystemInstructionNow,
    clearLogs,
  } = useRastabotiController();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", lowPowerDark);
  }, [lowPowerDark]);

  const isStandbyOrPaused = robotState === "ESPERA" || robotState === "PAUSA";
  const isMicOpen =
    robotState === "ESCUCHANDO" ||
    robotState === "CONTINUACION" ||
    (robotState === "HABLANDO" && !config.muteMicWhileSpeaking);
  const meta = STATE_META[robotState];

  const bleLabel =
    bleState === "connected"
      ? `BLE Conectado (${bleDeviceName || "HM-10"})`
      : bleState === "connecting"
        ? "Conectando BLE..."
        : bleState === "unsupported"
          ? "BLE no soportado"
          : "BLE Desconectado";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-zinc-900 bg-white/95 dark:bg-black/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single text brand wordmark */}
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
            Rastaboti Lab
          </span>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Secciones"
            className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setMobileTab("consola")}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mobileTab === "consola"
                  ? "text-slate-900 dark:text-zinc-100 underline underline-offset-4 decoration-amber-500"
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Consola
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("registro")}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer lg:hidden ${
                mobileTab === "registro"
                  ? "text-slate-900 dark:text-zinc-100 underline underline-offset-4 decoration-amber-500"
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Registro
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("ajustes")}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer lg:hidden ${
                mobileTab === "ajustes"
                  ? "text-slate-900 dark:text-zinc-100 underline underline-offset-4 decoration-amber-500"
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Ajustes
            </button>
            <a
              href="#panel-registro"
              className="hidden lg:inline py-1 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              Registro BLE
            </a>
            <a
              href="#panel-ajustes"
              className="hidden lg:inline py-1 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              Ajustes
            </a>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void connectBle()}
              disabled={bleState === "connecting"}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                bleState === "connected"
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950 hover:opacity-90"
              }`}
            >
              {bleState === "connected" ? (
                <BluetoothConnected className="w-4 h-4" />
              ) : (
                <Bluetooth className="w-4 h-4" />
              )}
              <span>
                {bleState === "connected"
                  ? "Desconectar HM-10"
                  : bleState === "connecting"
                    ? "Conectando..."
                    : "Conectar HM-10"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-red-800 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Cerrar aviso"
              className="p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Robot State Stage, Primary Controls, Photo & Transcript */}
          <div
            className={`lg:col-span-7 space-y-5 ${
              mobileTab !== "consola" ? "hidden lg:block" : ""
            }`}
          >
            {/* Primary State Card */}
            <section
              className={`rounded-2xl border ${meta.borderClass} bg-white dark:bg-zinc-950 p-5 sm:p-6 space-y-5 transition-colors`}
            >
              {/* Clean unboxed telemetry metadata row */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-zinc-200">
                  {bleState === "connected" && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  )}
                  {bleLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium">
                  {photoCount} {photoCount === 1 ? "foto tomada" : "fotos tomadas"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{cameraBusy ? "Cámara capturando" : "Cámara apagada"}</span>
                <span aria-hidden="true">·</span>
                <span>{isMicOpen ? "Micrófono abierto" : "Micrófono apagado"}</span>
                {liveConnected && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      Live activo
                    </span>
                  </>
                )}
              </div>

              {/* Focal State Hero */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="space-y-1.5">
                  <h1
                    className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${meta.titleClass}`}
                  >
                    {meta.title}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-xl leading-relaxed">
                    {meta.subtitle}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <RobotFace
                    state={robotState}
                    micLevel={micLevel}
                    lowPower={lowPowerDark}
                  />
                </div>
              </div>

              <SessionTimer
                state={robotState}
                onExpire={() => goToStandby("ESPERA", "Tiempo máximo de charla")}
              />

              {/* Audio Input Meter & Active Countdown */}
              <div className="pt-3 border-t border-slate-100 dark:border-zinc-900 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                  {isMicOpen ? (
                    <Mic className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <MicOff className="w-4 h-4 text-slate-400 dark:text-zinc-600 shrink-0" />
                  )}
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-[width] duration-75"
                      style={{
                        width: `${isMicOpen ? Math.max(4, Math.round(micLevel * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                  {countdownSec !== null ? (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      Auto-espera en {countdownSec}s
                    </span>
                  ) : robotState === "HABLANDO" ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Volume2 className="w-3.5 h-3.5" />
                      SPEAK_ON activo
                    </span>
                  ) : (
                    <span>
                      Espera {config.silenceTimeoutSec}s · Cont. {config.continuationWindowSec}s
                    </span>
                  )}
                </div>
              </div>

              {/* Primary Tap-and-Release Controls */}
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleBtnTalk("UI")}
                  className={`min-h-[56px] px-5 py-3.5 rounded-xl font-display text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-transform active:scale-[0.99] cursor-pointer ${
                    isStandbyOrPaused
                      ? "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                      : "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950 hover:opacity-90"
                  }`}
                >
                  {isStandbyOrPaused ? (
                    <>
                      <Radio className="w-5 h-5" />
                      Habla conmigo
                    </>
                  ) : (
                    <>
                      <Square className="w-4 h-4 fill-current" />
                      Cortar / Ir a espera
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => goToStandby("ESPERA", "Botón Cortar / ESPERA")}
                  disabled={robotState === "ESPERA"}
                  className="min-h-[56px] px-5 py-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Power className="w-4 h-4" />
                  Cortar / ESPERA
                </button>
              </div>
            </section>

            {/* Hardware Simulation & Manual Test Controls */}
            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Controles de prueba sin hardware
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-zinc-500">
                  HM-10 · FFE0/FFE1
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleBtnTalk("UI")}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 text-xs font-mono font-medium text-slate-800 dark:text-zinc-200 transition-colors cursor-pointer"
                >
                  Simular BTN_TALK
                </button>

                <button
                  type="button"
                  onClick={() => handleModeSimon("UI")}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 text-xs font-mono font-medium text-slate-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                  Simular MODE_SIMON
                </button>

                <button
                  type="button"
                  onClick={() => handleModeIdle("UI")}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 text-xs font-mono font-medium text-slate-800 dark:text-zinc-200 transition-colors cursor-pointer"
                >
                  Simular MODE_IDLE
                </button>

                <button
                  type="button"
                  onClick={() => void triggerManualPhoto()}
                  disabled={cameraBusy}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 text-xs font-medium text-slate-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  {cameraBusy ? "Capturando..." : "Capturar foto ahora"}
                </button>
              </div>
            </section>

            {/* Last Captured Photo & Live Dialogue Transcript */}
            <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 grid grid-cols-1 sm:grid-cols-12 gap-5">
              <div className="sm:col-span-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">
                    Última foto enviada
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                    Total: {photoCount}
                  </span>
                </div>

                {lastPhoto ? (
                  <div className="space-y-2">
                    <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-zinc-800 bg-black">
                      <img
                        src={lastPhoto.dataUrl}
                        alt={`Última captura: ${lastPhoto.reason}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                      {lastPhoto.capturedAt} · {lastPhoto.width}x{lastPhoto.height} ·{" "}
                      {lastPhoto.sizeKb} KB · {lastPhoto.reason}
                    </p>
                  </div>
                ) : (
                  <div className="aspect-[4/3] w-full rounded-xl border border-dashed border-slate-200 dark:border-zinc-800 flex flex-col items-center justify-center p-4 text-center gap-2">
                    <Camera className="w-6 h-6 text-slate-400 dark:text-zinc-600" />
                    <p className="text-xs text-slate-500 dark:text-zinc-500 leading-relaxed">
                      Sin captura aún. Se toma 1 foto al iniciar el turno y se apaga la cámara al instante.
                    </p>
                  </div>
                )}
              </div>

              <div className="sm:col-span-7 flex flex-col space-y-2.5 min-h-[180px]">
                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                  Transcripción reciente
                </span>

                <div className="flex-1 rounded-xl border border-slate-100 dark:border-zinc-900 bg-slate-50 dark:bg-black p-3 space-y-2.5 max-h-[220px] overflow-y-auto">
                  {transcripts.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-500 py-6 text-center">
                      Acá vas a ver lo que escucha y responde Rastaboti en tiempo real.
                    </p>
                  ) : (
                    transcripts.map((item) => (
                      <div key={item.id} className="text-xs leading-relaxed space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-zinc-500">
                          <span
                            className={
                              item.role === "robot"
                                ? "text-amber-600 dark:text-amber-400 font-semibold"
                                : "text-emerald-600 dark:text-emerald-400 font-semibold"
                            }
                          >
                            {item.role === "robot" ? "Rastaboti" : "Persona"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{item.timestamp}</span>
                        </div>
                        <p className="text-slate-800 dark:text-zinc-200">{item.text}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Event Log & Settings */}
          <div className="lg:col-span-5 space-y-5">
            <div
              id="panel-registro"
              className={mobileTab !== "registro" ? "hidden lg:block" : ""}
            >
              <EventLogPanel logs={logs} onClear={clearLogs} />
            </div>

            <div
              id="panel-ajustes"
              className={mobileTab !== "ajustes" ? "hidden lg:block" : ""}
            >
              <SettingsPanel
                config={config}
                setConfig={setConfig}
                onApplyPersonality={applySystemInstructionNow}
                lowPowerDark={lowPowerDark}
                onToggleLowPower={() => setLowPowerDark((prev) => !prev)}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
