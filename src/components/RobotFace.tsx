import { RobotState } from "../types/robot";

interface RobotFaceProps {
  state: RobotState;
  micLevel: number;
  lowPower: boolean;
}

export function RobotFace({ state, micLevel, lowPower }: RobotFaceProps) {
  const isListening = state === "ESCUCHANDO" || state === "CONTINUACION";
  const isSpeaking = state === "HABLANDO";
  const isCapturing = state === "CAPTURANDO";
  const isPaused = state === "PAUSA";
  const isIdle = state === "ESPERA";

  const accentStroke = isSpeaking
    ? "#f59e0b"
    : isListening
      ? "#10b981"
      : isCapturing
        ? "#38bdf8"
        : isPaused
          ? "#a855f7"
          : lowPower
            ? "#52525b"
            : "#64748b";

  const mouthHeight = isSpeaking
    ? 14
    : isListening
      ? Math.max(4, Math.min(12, Math.round(4 + micLevel * 12)))
      : 3;

  return (
    <svg
      viewBox="0 0 180 100"
      className="w-36 h-20 shrink-0 select-none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="172"
        height="92"
        rx="18"
        fill="none"
        stroke={accentStroke}
        strokeWidth="2"
        strokeOpacity={isIdle ? 0.5 : 0.9}
      />

      {/* Left Eye */}
      {isIdle || isPaused ? (
        <line
          x1="44"
          y1="40"
          x2="68"
          y2="40"
          stroke={accentStroke}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      ) : isCapturing ? (
        <circle
          cx="56"
          cy="40"
          r="11"
          fill="none"
          stroke={accentStroke}
          strokeWidth="3"
        />
      ) : (
        <circle cx="56" cy="40" r="10" fill={accentStroke} />
      )}

      {/* Right Eye */}
      {isIdle || isPaused ? (
        <line
          x1="112"
          y1="40"
          x2="136"
          y2="40"
          stroke={accentStroke}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      ) : isCapturing ? (
        <circle
          cx="124"
          cy="40"
          r="11"
          fill="none"
          stroke={accentStroke}
          strokeWidth="3"
        />
      ) : (
        <circle cx="124" cy="40" r="10" fill={accentStroke} />
      )}

      {/* Mouth / Acoustic Bar */}
      <rect
        x="62"
        y={72 - mouthHeight / 2}
        width="56"
        height={mouthHeight}
        rx={mouthHeight / 2}
        fill={accentStroke}
        fillOpacity={isIdle ? 0.45 : 0.95}
      />
    </svg>
  );
}
