import { Dispatch, SetStateAction } from "react";
import { RobotConfig } from "../types/robot";

// Biblioteca: el efecto N es el archivo N.mp3 de la carpeta 02
export function EffectsLibrary({
  config,
  setConfig,
}: {
  config: RobotConfig;
  setConfig: Dispatch<SetStateAction<RobotConfig>>;
}) {
  const palabras = (config.efectos ?? "bocina\ngrito\nrisa").split("\n");
  const frases = (config.frases ?? "").split("\n");
  const campo =
    "w-full rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black px-3 py-2 text-sm text-slate-900 dark:text-zinc-100";

  const cambiar = (clave: "efectos" | "frases", i: number, valor: string) => {
    const lista = clave === "efectos" ? [...palabras] : [...frases];
    while (lista.length <= i) lista.push("");
    lista[i] = valor;
    setConfig((p) => ({ ...p, [clave]: lista.join("\n") }));
  };

  return (
    <div className="space-y-3 text-xs text-slate-500 dark:text-zinc-400">
      <div>
        Efectos por voz. Frase opcional: se dice antes del sonido. Con * adelante es una orden
        y el sonido va al final. Con + adelante es una orden con música de fondo; +25 pide un relato de unos 25 segundos.
      </div>
      {palabras.map((palabra, i) => (
        <div key={i} className="space-y-1">
          <div>Archivo {String(i + 1).padStart(3, "0")}.mp3</div>
          <input type="text" value={palabra} placeholder="Palabra clave" className={campo}
            onChange={(e) => cambiar("efectos", i, e.target.value)} />
          <input type="text" value={frases[i] ?? ""} placeholder="Frase antes del sonido (opcional)" className={campo}
            onChange={(e) => cambiar("frases", i, e.target.value)} />
        </div>
      ))}
      <button type="button"
        onClick={() => setConfig((p) => ({ ...p, efectos: [...palabras, ""].join("\n") }))}
        className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-zinc-800 font-semibold">
        + Agregar efecto
      </button>
      <label className="block">
        Palabra secreta para las burbujas
        <input type="text" value={config.palabraSecreta ?? "magia"} className={`mt-1 ${campo}`}
          onChange={(e) => setConfig((p) => ({ ...p, palabraSecreta: e.target.value }))} />
      </label>
      <p>Los cambios valen desde la próxima charla.</p>
    </div>
  );
}
