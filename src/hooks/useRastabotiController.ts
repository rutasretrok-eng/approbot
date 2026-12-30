import { useCallback, useEffect, useRef, useState } from "react";
import { RobotAudioEngine } from "../services/audioEngine";
import { Hm10BleService } from "../services/bleService";
import { captureSinglePhoto } from "../services/cameraService";
import {
  BleConnectionState,
  CapturedPhoto,
  DEFAULT_ROBOT_CONFIG,
  DEFAULT_GREETING,
  EventLogEntry,
  LogCategory,
  RobotConfig,
  RobotState,
} from "../types/robot";

function formatTime(): string {
  return new Date().toLocaleTimeString("es-AR", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export interface TranscriptItem {
  id: string;
  role: "user" | "robot";
  text: string;
  timestamp: string;
}

export function useRastabotiController() {
  const [robotState, setRobotState] = useState<RobotState>("ESPERA");
  const [bleState, setBleState] = useState<BleConnectionState>(() =>
    Hm10BleService.isSupported() ? "disconnected" : "unsupported"
  );
  const [bleDeviceName, setBleDeviceName] = useState<string>("");
  const [photoCount, setPhotoCount] = useState<number>(0);
  const [lastPhoto, setLastPhoto] = useState<CapturedPhoto | null>(null);
  const [logs, setLogs] = useState<EventLogEntry[]>([]);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [cameraBusy, setCameraBusy] = useState<boolean>(false);
  const [liveConnected, setLiveConnected] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  // Los ajustes se guardan en este celular y se recuperan al abrir la app
  const [config, setConfig] = useState<RobotConfig>(() => {
    try {
      const saved = window.localStorage.getItem("rastabotiConfig");
      if (saved) return { ...DEFAULT_ROBOT_CONFIG, ...JSON.parse(saved) };
    } catch {
      // sin almacenamiento: se usan los valores de fábrica
    }
    return DEFAULT_ROBOT_CONFIG;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("rastabotiConfig", JSON.stringify(config));
    } catch {
      // ignorar
    }
  }, [config]);

  // Refs to avoid stale closures inside audio/WS/BLE/timer callbacks
  const robotStateRef = useRef<RobotState>("ESPERA");
  const configRef = useRef<RobotConfig>(DEFAULT_ROBOT_CONFIG);
  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef<boolean>(false);
  const bleRef = useRef<Hm10BleService | null>(null);
  const audioRef = useRef<RobotAudioEngine | null>(null);

  const silenceTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const speechDetectedRef = useRef<boolean>(false);
  const greetingRef = useRef<boolean>(false); // true mientras el robot saluda
  const backgroundRef = useRef<boolean>(false); // hay música de fondo sonando
  // Música que se corta cuando el robot termina su relato
  const storyRef = useRef<{ desde: number; hablo: boolean } | null>(null);
  const [turno, setTurno] = useState<{ estado: "bloqueado" | "listo" | "jugando" | "libre"; hasta: number }>(
    { estado: "bloqueado", hasta: 0 }
  );
  const [minutosTurno, setMinutosTurnoState] = useState<number>(
    () => Number(window.localStorage.getItem("rastabotiMinutosTurno")) || 3
  );
  // Sonido que espera a que el robot termine su frase
  const pendingFxRef = useRef<{ cmd: string; hablo: boolean; timer: number } | null>(null);
  const photoCapturedForTurnRef = useRef<boolean>(false);
  const isCapturingRef = useRef<boolean>(false);
  const vadStreakRef = useRef<number>(0);
  const turnTokenRef = useRef<number>(0);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const setStateSynced = useCallback((next: RobotState) => {
    robotStateRef.current = next;
    setRobotState(next);
  }, []);

  const addLog = useCallback(
    (category: LogCategory, message: string, level: EventLogEntry["level"] = "info") => {
      const entry: EventLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatTime(),
        category,
        message,
        level,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 120));
    },
    []
  );

  const appendTranscript = useCallback((role: "user" | "robot", text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[0];
      // Merge streaming fragments from the same speaker if recent
      if (last && last.role === role) {
        const updated: TranscriptItem = {
          ...last,
          text: `${last.text} ${clean}`.replace(/\s+/g, " ").trim(),
          timestamp: formatTime(),
        };
        return [updated, ...prev.slice(1)];
      }
      return [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean,
          timestamp: formatTime(),
        },
        ...prev,
      ].slice(0, 30);
    });
  }, []);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setCountdownSec(null);
  }, []);

  const closeLiveSocket = useCallback(() => {
    wsReadyRef.current = false;
    setLiveConnected(false);
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "stop" }));
        }
        ws.close();
      } catch {
        // ignore
      }
    }
  }, []);

  const goToStandby = useCallback(
    (targetState: "ESPERA" | "PAUSA", reason: string) => {
      turnTokenRef.current += 1;
      clearTimers();

      // Al cerrar la charla se corta la música de fondo
      storyRef.current = null;
      if (backgroundRef.current) {
        backgroundRef.current = false;
        bleRef.current?.sendCommand("CMD_PARAR");
      }

      const prevState = robotStateRef.current;
      const wasSpeaking =
        prevState === "HABLANDO" || Boolean(audioRef.current?.getIsPlaying());

      audioRef.current?.stopMicrophone();
      audioRef.current?.stopPlayback(false);
      setMicLevel(0);

      if (wasSpeaking) {
        bleRef.current?.sendCommand("SPEAK_OFF");
      }
      if (
        prevState === "ESCUCHANDO" ||
        prevState === "CONTINUACION" ||
        prevState === "HABLANDO" ||
        prevState === "CAPTURANDO"
      ) {
        bleRef.current?.sendCommand("LISTEN_OFF");
      }

      closeLiveSocket();
      setStateSynced(targetState);
      addLog("SYS", `→ ${targetState} (${reason})`, targetState === "PAUSA" ? "warn" : "info");
    },
    [addLog, clearTimers, closeLiveSocket, setStateSynced]
  );

  const startCountdown = useCallback(
    (seconds: number, onExpire: () => void) => {
      clearTimers();
      const clamped = Math.max(1, Math.round(seconds));
      const deadline = Date.now() + clamped * 1000;
      setCountdownSec(clamped);

      countdownIntervalRef.current = window.setInterval(() => {
        const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        setCountdownSec(remaining);
      }, 250);

      silenceTimerRef.current = window.setTimeout(() => {
        clearTimers();
        onExpire();
      }, clamped * 1000);
    },
    [clearTimers]
  );

  const sendLiveJson = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const captureAndSendFreshPhoto = useCallback(
    async (reason: string, activeToken?: number): Promise<void> => {
      if (isCapturingRef.current) return;
      isCapturingRef.current = true;
      setCameraBusy(true);
      addLog("CAM", `Abriendo cámara para 1 foto (${reason})...`);

      try {
        const photo = await captureSinglePhoto(configRef.current.facingMode, reason);
        // Check if turn was cancelled while camera was snapping
        if (activeToken !== undefined && activeToken !== turnTokenRef.current) {
          addLog("CAM", "Foto descartada (turno cancelado) · cámara apagada", "warn");
          return;
        }
        setPhotoCount((c) => c + 1);
        setLastPhoto(photo);
        addLog(
          "CAM",
          `Foto capturada (${photo.width}x${photo.height}, ${photo.sizeKb} KB) · cámara apagada`,
          "success"
        );

        const sent = sendLiveJson({
          type: "image",
          data: photo.base64,
          mimeType: photo.mimeType,
        });
        if (sent) {
          addLog("GEMINI", "Foto enviada como contexto visual del turno", "success");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error al capturar foto";
        addLog("CAM", `Sin cámara / permiso: ${msg} (continúa solo voz)`, "warn");
      } finally {
        isCapturingRef.current = false;
        setCameraBusy(false);
      }
    },
    [addLog, sendLiveJson]
  );

  const openLiveSession = useCallback((): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsReadyRef.current) {
        resolve();
        return;
      }

      closeLiveSocket();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      // Servidor en Railway: usa la variable de Vercel y, si falta, la direccion fija
      // @ts-ignore
      let base: string = (import.meta.env.VITE_LIVE_WS_URL || "").trim();
      if (!base && window.location.hostname.endsWith(".vercel.app")) {
        base = "https://approbot-production.up.railway.app";
      }
      base = base
        .replace(/^https:\/\//i, "wss://")
        .replace(/^http:\/\//i, "ws://")
        .replace(/\/+$/, "");
      const wsUrl = base
        ? base.endsWith("/api/live")
          ? base
          : `${base}/api/live`
        : `${protocol}//${window.location.host}/api/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let settled = false;
      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Tiempo de espera agotado conectando con Gemini Live."));
        }
      }, 12000);

      ws.onopen = () => {
        addLog("GEMINI", "WebSocket conectado · iniciando sesión gemini-4-live...");
        ws.send(
          JSON.stringify({
            type: "start",
            systemInstruction: configRef.current.systemInstruction,
            voiceName: configRef.current.voiceName,
            efectos: (configRef.current.efectos ?? "bocina\ngrito\nrisa").split("\n"),
            palabraSecreta: configRef.current.palabraSecreta ?? "magia",
            frases: (configRef.current.frases ?? "").split("\n"),
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          reason?: string;
        };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === "ready") {
          wsReadyRef.current = true;
          setLiveConnected(true);
          setErrorBanner(null);
          addLog("GEMINI", "Sesión Gemini Live lista", "success");
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimeout);
            resolve();
          }
          return;
        }

        if (msg.type === "robotCommand" && (msg as { cmd?: string }).cmd) {
          const cmd = (msg as { cmd?: string }).cmd as string;
          addLog("GEMINI", `Función por voz: ${cmd}`);
          bleRef.current?.sendCommand(cmd);
          return;
        }

        if (msg.type === "pendingEffect" && (msg as { cmd?: string }).cmd) {
          const cmd = (msg as { cmd?: string }).cmd as string;
          if (pendingFxRef.current) window.clearTimeout(pendingFxRef.current.timer);
          const timer = window.setTimeout(() => {
            pendingFxRef.current = null;
            bleRef.current?.sendCommand(cmd);
          }, 12000); // respaldo si no llega a decir la frase
          pendingFxRef.current = { cmd, hablo: false, timer };
          addLog("GEMINI", `Sonido al terminar: ${cmd}`);
          return;
        }

        if (msg.type === "backgroundSound" && (msg as { cmd?: string }).cmd) {
          backgroundRef.current = true;
          storyRef.current = (msg as { stopAtEnd?: boolean }).stopAtEnd
            ? { desde: Date.now(), hablo: false }
            : null;
          addLog("GEMINI", `Música de fondo: ${(msg as { cmd?: string }).cmd}`);
          bleRef.current?.sendCommand((msg as { cmd?: string }).cmd as string);
          return;
        }

        if (msg.type === "audio" && msg.data) {
          if (pendingFxRef.current) pendingFxRef.current.hablo = true;
          if (storyRef.current) storyRef.current.hablo = true;
          audioRef.current?.enqueueOutputAudio(msg.data);
          return;
        }

        if (msg.type === "inputTranscript" && msg.text) {
          appendTranscript("user", msg.text);
          // If Gemini detected speech during continuation window before local RMS threshold, trigger photo
          if (
            robotStateRef.current === "CONTINUACION" &&
            !photoCapturedForTurnRef.current
          ) {
            photoCapturedForTurnRef.current = true;
            speechDetectedRef.current = true;
            clearTimers();
            setStateSynced("ESCUCHANDO");
            addLog("AUDIO", "Nueva intervención detectada (transcripción) · actualizando escena");
            void captureAndSendFreshPhoto("Nueva intervención", turnTokenRef.current);
          } else if (robotStateRef.current === "ESCUCHANDO" && !speechDetectedRef.current) {
            speechDetectedRef.current = true;
            clearTimers();
          }
          return;
        }

        if (msg.type === "outputTranscript" && msg.text) {
          appendTranscript("robot", msg.text);
          return;
        }

        if (msg.type === "interrupted") {
          addLog("GEMINI", "Respuesta interrumpida por voz del usuario", "warn");
          audioRef.current?.stopPlayback(true);
          return;
        }

        if (msg.type === "turnComplete") {
          audioRef.current?.markServerTurnComplete();
          return;
        }

        if (msg.type === "error") {
          const errText = msg.message || "Error en Gemini Live";
          setErrorBanner(errText);
          addLog("GEMINI", errText, "error");
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimeout);
            reject(new Error(errText));
          } else if (robotStateRef.current !== "ESPERA" && robotStateRef.current !== "PAUSA") {
            goToStandby("ESPERA", "Error en sesión Live");
          }
          return;
        }

        if (msg.type === "closed") {
          wsReadyRef.current = false;
          setLiveConnected(false);
          if (robotStateRef.current !== "ESPERA" && robotStateRef.current !== "PAUSA") {
            addLog("GEMINI", msg.reason || "Sesión cerrada por el servidor", "warn");
            goToStandby("ESPERA", "Sesión Live cerrada");
          }
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error("Error de conexión WebSocket con el servidor."));
        }
      };

      ws.onclose = () => {
        wsReadyRef.current = false;
        setLiveConnected(false);
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error("WebSocket cerrado antes de iniciar Gemini Live."));
        }
      };
    });
  }, [
    addLog,
    appendTranscript,
    captureAndSendFreshPhoto,
    clearTimers,
    closeLiveSocket,
    goToStandby,
    setStateSynced,
  ]);

  const startTurn = useCallback(
    async (triggerSource: string) => {
      if (robotStateRef.current !== "ESPERA" && robotStateRef.current !== "PAUSA") {
        return;
      }

      setErrorBanner(null);
      const token = ++turnTokenRef.current;
      clearTimers();
      speechDetectedRef.current = false;
      photoCapturedForTurnRef.current = true;
      vadStreakRef.current = 0;

      setStateSynced("CAPTURANDO");
      addLog("SYS", `Turno iniciado por ${triggerSource}`);

      try {
        await audioRef.current?.ensurePlaybackReady();

        // Connect Live WS and capture 1 fresh photo concurrently, then release camera immediately
        await Promise.all([
          openLiveSession(),
          captureAndSendFreshPhoto("Inicio de turno", token),
        ]);

        if (token !== turnTokenRef.current) return;

        greetingRef.current = true;
        if (pendingFxRef.current) window.clearTimeout(pendingFxRef.current.timer);
        pendingFxRef.current = null;
        await audioRef.current?.startMicrophone();
        if (token !== turnTokenRef.current) {
          audioRef.current?.stopMicrophone();
          return;
        }

        bleRef.current?.sendCommand("LISTEN_ON");
        setStateSynced("ESCUCHANDO");

        // El robot toma la iniciativa: saluda primero y despues escucha
        sendLiveJson({
          type: "text",
          text: configRef.current.greetingText || DEFAULT_GREETING,
        });
        addLog(
          "AUDIO",
          `Micrófono abierto · esperando voz (${configRef.current.silenceTimeoutSec}s máx.)`,
          "success"
        );

        startCountdown(configRef.current.silenceTimeoutSec, () => {
          if (robotStateRef.current === "ESCUCHANDO" && !speechDetectedRef.current) {
            addLog("SYS", "Sin voz detectada en el tiempo de espera inicial", "warn");
            goToStandby("ESPERA", "Silencio inicial agotado");
          }
        });
      } catch (err) {
        if (token !== turnTokenRef.current) return;
        const msg = err instanceof Error ? err.message : "No se pudo iniciar el turno";
        setErrorBanner(msg);
        addLog("SYS", msg, "error");
        goToStandby("ESPERA", "Fallo al iniciar turno");
      }
    },
    [
      addLog,
      captureAndSendFreshPhoto,
      clearTimers,
      goToStandby,
      openLiveSession,
      sendLiveJson,
      setStateSynced,
      startCountdown,
    ]
  );

  const handleBtnTalk = useCallback(
    (source: "BLE" | "UI") => {
      const current = robotStateRef.current;
      if (current === "ESPERA" || current === "PAUSA") {
        void startTurn(source === "BLE" ? "BLE BTN_TALK" : "Botón Habla conmigo");
      } else {
        goToStandby("ESPERA", source === "BLE" ? "Corte por BTN_TALK" : "Corte manual");
      }
    },
    [goToStandby, startTurn]
  );

  const handleModeSimon = useCallback(
    (source: "BLE" | "UI") => {
      goToStandby("PAUSA", source === "BLE" ? "BLE MODE_SIMON" : "Simulación MODE_SIMON");
    },
    [goToStandby]
  );

  const handleModeIdle = useCallback(
    (source: "BLE" | "UI") => {
      if (robotStateRef.current === "PAUSA") {
        setStateSynced("ESPERA");
        addLog(
          "SYS",
          `→ ESPERA (${source === "BLE" ? "BLE MODE_IDLE" : "Simulación MODE_IDLE"})`
        );
      } else if (robotStateRef.current !== "ESPERA") {
        goToStandby("ESPERA", source === "BLE" ? "BLE MODE_IDLE" : "Corte manual");
      }
    },
    [addLog, goToStandby, setStateSynced]
  );

  // Initialize BLE & Audio Engine once on mount
  useEffect(() => {
    const ble = new Hm10BleService({
      onCommand: (cmd) => {
        if (cmd === "BTN_TALK") {
          handleBtnTalk("BLE");
        } else if (cmd === "MODE_SIMON") {
          handleModeSimon("BLE");
        } else if (cmd === "MODE_IDLE") {
          handleModeIdle("BLE");
        } else if (cmd.startsWith("TURNO_INI_")) {
          setTurno({ estado: "jugando", hasta: Date.now() + Number(cmd.slice(10)) * 1000 });
        } else if (cmd === "TURNO_LISTO") {
          setTurno({ estado: "listo", hasta: 0 });
        } else if (cmd === "TURNO_LIBRE") {
          setTurno({ estado: "libre", hasta: 0 });
        } else if (cmd === "TURNO_FIN") {
          setTurno({ estado: "bloqueado", hasta: 0 });
          handleModeIdle("BLE"); // cierra la charla
        } else {
          addLog("BLE_RX", `Comando no reconocido: ${cmd}`, "warn");
        }
      },
      onDisconnected: (reason) => {
        setBleState(Hm10BleService.isSupported() ? "disconnected" : "unsupported");
        setBleDeviceName("");
        addLog("SYS", reason || "HM-10 desconectado", "warn");
      },
      onLog: (direction, text) => {
        if (direction === "RX") addLog("BLE_RX", text, "info");
        else if (direction === "TX") addLog("BLE_TX", text, "success");
        else addLog("SYS", text, "info");
      },
    });
    bleRef.current = ble;

    const audio = new RobotAudioEngine({
      onMicPcmBase64: (base64, rms) => {
        setMicLevel(Math.min(1, rms * 6));

        const state = robotStateRef.current;
        if (state !== "ESCUCHANDO" && state !== "CONTINUACION" && state !== "HABLANDO") {
          return;
        }

        // Durante el saludo, o si habla con el micrófono silenciado, se envía silencio
        // (cortar el envío de golpe hacía que Gemini se interrumpiera)
        if (greetingRef.current || (state === "HABLANDO" && configRef.current.muteMicWhileSpeaking)) {
          vadStreakRef.current = 0;
          if (wsReadyRef.current) {
            sendLiveJson({ type: "audio", data: window.btoa("\0".repeat(window.atob(base64).length)) });
          }
          return;
        }

        if (rms >= configRef.current.vadThreshold) {
          vadStreakRef.current += 1;
        } else {
          vadStreakRef.current = 0;
        }

        // First speech onset in ESCUCHANDO clears initial silence timeout
        if (state === "ESCUCHANDO" && !speechDetectedRef.current && vadStreakRef.current >= 2) {
          speechDetectedRef.current = true;
          clearTimers();
          addLog("AUDIO", "Voz detectada · escuchando turno");
        }

        // Speech onset in CONTINUACION triggers ONE fresh photo + returns to ESCUCHANDO
        if (
          state === "CONTINUACION" &&
          !photoCapturedForTurnRef.current &&
          vadStreakRef.current >= 2
        ) {
          photoCapturedForTurnRef.current = true;
          speechDetectedRef.current = true;
          clearTimers();
          setStateSynced("ESCUCHANDO");
          addLog("AUDIO", "Persona volvió a hablar · capturando foto fresca");
          void captureAndSendFreshPhoto("Nueva intervención en continuación", turnTokenRef.current);
        }

        if (wsReadyRef.current) {
          sendLiveJson({ type: "audio", data: base64 });
        }
      },
      onPlaybackStart: () => {
        clearTimers();
        vadStreakRef.current = 0;
        setStateSynced("HABLANDO");
        bleRef.current?.sendCommand("SPEAK_ON");
        addLog("AUDIO", "Robot hablando · enviado SPEAK_ON");
      },
      onPlaybackEnd: () => {
        greetingRef.current = false;
        const fx = pendingFxRef.current;
        const story = storyRef.current;
        if (story?.hablo && Date.now() - story.desde > 6000) {
          storyRef.current = null;
          backgroundRef.current = false;
          bleRef.current?.sendCommand("CMD_PARAR");
        }
        if (fx?.hablo) {
          window.clearTimeout(fx.timer);
          pendingFxRef.current = null;
          bleRef.current?.sendCommand(fx.cmd);
        }
        bleRef.current?.sendCommand("SPEAK_OFF");
        addLog("AUDIO", "Robot terminó de hablar · enviado SPEAK_OFF");

        const current = robotStateRef.current;
        if (current === "ESPERA" || current === "PAUSA") return;

        // Enter short continuation window
        photoCapturedForTurnRef.current = false;
        speechDetectedRef.current = false;
        vadStreakRef.current = 0;
        setStateSynced("CONTINUACION");
        addLog(
          "SYS",
          `Ventana de continuación (${configRef.current.continuationWindowSec}s)`
        );

        startCountdown(configRef.current.continuationWindowSec, () => {
          if (robotStateRef.current === "CONTINUACION") {
            addLog("SYS", "Nadie respondió en la ventana de continuación");
            goToStandby("ESPERA", "Ventana de continuación vencida");
          }
        });
      },
      onError: (msg) => {
        setErrorBanner(msg);
        addLog("AUDIO", msg, "error");
      },
    });
    audioRef.current = audio;

    return () => {
      clearTimers();
      audio.dispose();
      ble.disconnect(true);
      closeLiveSocket();
    };
  }, [
    addLog,
    captureAndSendFreshPhoto,
    clearTimers,
    closeLiveSocket,
    goToStandby,
    handleBtnTalk,
    handleModeIdle,
    handleModeSimon,
    sendLiveJson,
    setStateSynced,
    startCountdown,
  ]);

  const connectBle = useCallback(async () => {
    await audioRef.current?.ensurePlaybackReady().catch(() => undefined);

    if (!bleRef.current) return;
    if (bleRef.current.isConnected()) {
      bleRef.current.disconnect();
      return;
    }

    if (!Hm10BleService.isSupported()) {
      setBleState("unsupported");
      setErrorBanner(
        "Web Bluetooth no está disponible en este navegador. Usá Chrome en Android o Desktop sobre HTTPS; mientras tanto podés usar los botones de simulación."
      );
      addLog("SYS", "Web Bluetooth no soportado en este navegador", "warn");
      return;
    }

    setErrorBanner(null);
    setBleState("connecting");
    try {
      const name = await bleRef.current.connect();
      setBleState("connected");
      setBleDeviceName(name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo conectar al HM-10";
      setBleState("disconnected");
      // User cancelling the Chrome BLE picker is normal; log quietly without alarming banner
      if (msg.toLowerCase().includes("cancel")) {
        addLog("SYS", "Selección BLE cancelada por el usuario", "info");
      } else {
        setErrorBanner(msg);
        addLog("SYS", `Error BLE: ${msg}`, "error");
      }
    }
  }, [addLog]);

  const triggerManualPhoto = useCallback(async () => {
    await captureAndSendFreshPhoto("Captura manual");
  }, [captureAndSendFreshPhoto]);

  const applySystemInstructionNow = useCallback(() => {
    if (wsReadyRef.current) {
      sendLiveJson({
        type: "updateSystemInstruction",
        systemInstruction: configRef.current.systemInstruction,
      });
      addLog("GEMINI", "Personalidad actualizada en la sesión activa", "success");
    } else {
      addLog("SYS", "Personalidad guardada para el próximo turno", "info");
    }
  }, [addLog, sendLiveJson]);

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return {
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
    sendRobotCommand: (cmd: string) => {
      // Antes de habilitar se informa la duración elegida
      if (cmd === "CMD_TURNO") bleRef.current?.sendCommand(`CMD_TIEMPO_${minutosTurno}`);
      bleRef.current?.sendCommand(cmd);
    },
    turno,
    minutosTurno,
    setMinutosTurno: (m: number) => {
      setMinutosTurnoState(m);
      window.localStorage.setItem("rastabotiMinutosTurno", String(m));
      bleRef.current?.sendCommand(`CMD_TIEMPO_${m}`);
    },
    applySystemInstructionNow,
    clearLogs,
  };
}
