export type RobotState =
  | "ESPERA"
  | "CAPTURANDO"
  | "ESCUCHANDO"
  | "HABLANDO"
  | "CONTINUACION"
  | "PAUSA";

export type BleConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "unsupported";

export type LogCategory = "BLE_RX" | "BLE_TX" | "CAM" | "GEMINI" | "AUDIO" | "SYS";

export interface EventLogEntry {
  id: string;
  timestamp: string;
  category: LogCategory;
  message: string;
  level?: "info" | "warn" | "error" | "success";
}

export interface CapturedPhoto {
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKb: number;
  capturedAt: string;
  reason: string;
}

export interface RobotConfig {
  systemInstruction: string;
  silenceTimeoutSec: number;
  continuationWindowSec: number;
  voiceName: string;
  facingMode: "user" | "environment";
  muteMicWhileSpeaking: boolean;
  vadThreshold: number;
  greetingText?: string;
  efectos?: string;
  frases?: string;
  palabraSecreta?: string;
}

export const DEFAULT_GREETING =
  "Uma pessoa apertou o botão para falar com você. Comece você: cumprimente em uma ou duas frases curtas, proponha algo ou faça uma pergunta, e depois espere a resposta.";

export const DEFAULT_SYSTEM_INSTRUCTION =
  "Sos Rastaboti (también conocido como Brincabot), un robot animatrónico amigable, curioso y divertido. Respondé siempre en español claro, con frases cortas, alegres y fáciles de entender, aptas para chicos y adultos. Cuando recibas una foto nueva, observá quién o qué hay frente a vos y respondé con naturalidad sin sonar robótico.";

export const DEFAULT_ROBOT_CONFIG: RobotConfig = {
  systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
  silenceTimeoutSec: 8,
  continuationWindowSec: 6,
  voiceName: "Puck",
  facingMode: "user",
  muteMicWhileSpeaking: true,
  vadThreshold: 0.025,
};

export const VOICE_OPTIONS = [
  { id: "Puck", label: "Puck (Juguetón)" },
  { id: "Zephyr", label: "Zephyr (Amigable)" },
  { id: "Kore", label: "Kore (Clara)" },
  { id: "Charon", label: "Charon (Grave)" },
  { id: "Fenrir", label: "Fenrir (Enérgico)" },
];
