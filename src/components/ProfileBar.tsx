import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { DEFAULT_GREETING, RobotConfig } from "../types/robot";

// Perfiles: cada uno recuerda su prompt, su voz y su saludo
const PROFILES = [
  { id: "navidad", label: "Navidad", greeting: "Uma pessoa apertou o botão para falar com você. Comece você: deseje feliz Natal em uma ou duas frases curtas, proponha uma adivinha ou uma brincadeira de Natal e espere a resposta." },
  { id: "diario", label: "Todo el año", greeting: DEFAULT_GREETING },
  { id: "ninos", label: "Niños", greeting: "Uma criança apertou o botão para falar com você. Comece você: cumprimente com alegria, em palavras simples, proponha uma brincadeira curta e espere a resposta." },
];
const KEY = "rastabotiProfiles";
const ACTIVE_KEY = "rastabotiActiveProfile";

function readProfiles(): Record<string, Partial<RobotConfig>> {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

export function ProfileBar({
  config,
  setConfig,
}: {
  config: RobotConfig;
  setConfig: Dispatch<SetStateAction<RobotConfig>>;
}) {
  const [active, setActive] = useState(
    () => window.localStorage.getItem(ACTIVE_KEY) || "navidad"
  );
  const greeting =
    config.greetingText ?? PROFILES.find((p) => p.id === active)?.greeting ?? DEFAULT_GREETING;

  // Lo que se edita se guarda solo en el perfil elegido
  useEffect(() => {
    const all = readProfiles();
    all[active] = {
      systemInstruction: config.systemInstruction,
      voiceName: config.voiceName,
      greetingText: greeting,
    };
    window.localStorage.setItem(KEY, JSON.stringify(all));
    window.localStorage.setItem(ACTIVE_KEY, active);
  }, [active, config.systemInstruction, config.voiceName, greeting]);

  const choose = (id: string) => {
    const saved = readProfiles()[id];
    const profile = PROFILES.find((p) => p.id === id)!;
    // Un perfil nuevo parte del prompt y la voz actuales
    setConfig((prev) => ({ ...prev, greetingText: profile.greeting, ...saved }));
    setActive(id);
  };

  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">Perfil</div>
      <div className="grid grid-cols-3 gap-2">
        {PROFILES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => choose(p.id)}
            className={`min-h-[44px] rounded-xl text-xs font-semibold ${
              active === p.id
                ? "bg-emerald-600 text-white"
                : "border border-slate-300 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <label className="block text-xs text-slate-500 dark:text-zinc-400">
        Cómo debe saludar (instrucción para este perfil)
        <textarea
          rows={3}
          value={greeting}
          onChange={(e) => setConfig((prev) => ({ ...prev, greetingText: e.target.value }))}
          className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100"
        />
      </label>
    </div>
  );
}
