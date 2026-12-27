import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality, Session } from "@google/genai";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SYSTEM_INSTRUCTION =
  "Sos Rastaboti (también conocido como Brincabot), un robot animatrónico amigable, curioso y divertido. Respondé siempre en español rioplatense o neutro claro, con frases cortas, naturales y expresivas, aptas para chicos y adultos. Cuando recibas una foto nueva de la cámara, observá qué hay o quién está frente a vos y respondé con naturalidad como si lo estuvieras mirando, sin decir 'en la imagen veo'.";

// Sin tildes ni mayúsculas, para comparar palabras
const normalizar = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Gemini puede activar los efectos de la biblioteca que manda la app
const crearHerramientas = (efectos: string[]) => {
  const nombres = efectos.filter(Boolean);
  if (nombres.length === 0) return undefined;
  return [
    {
      functionDeclarations: [
        {
          name: "parar_musica",
          description: "Detiene la música o el sonido de fondo. Usala cuando termine el juego o el cuento, o si lo piden.",
        },
        {
          name: "reproducir_efecto",
          description:
            "Reproduce un efecto de sonido del robot. Usala cuando una persona diga el nombre de un efecto o lo pida, en cualquier idioma.",
          parameters: {
            type: "OBJECT",
            properties: { efecto: { type: "STRING", enum: nombres } },
            required: ["efecto"],
          },
        },
      ],
    },
  ];
};

// Live API (BidiGenerateContent) requires v1beta
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface ClientMessage {
  type: "start" | "audio" | "image" | "text" | "updateSystemInstruction" | "stop";
  systemInstruction?: string;
  voiceName?: string;
  data?: string;
  mimeType?: string;
  text?: string;
  efectos?: string[];
  palabraSecreta?: string;
  frases?: string[];
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  const wss = new WebSocketServer({ server, path: "/api/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let session: Session | null = null;
    let isClosing = false;
    let isReady = false;
    const pendingMessages: ClientMessage[] = [];
    // La palabra secreta la revisa el servidor: Gemini no la conoce
    let efectos: string[] = [];
    let frases: string[] = [];
    const ultimoUso: Record<number, number> = {};
    let palabraSecreta = "";
    let escuchado = "";
    let premioUsado = false;

    const revisarPalabraSecreta = (texto: string) => {
      escuchado = (escuchado + texto).slice(-200);
      if (premioUsado || !palabraSecreta) return;
      const palabras = normalizar(escuchado).split(/[^a-z0-9]+/);
      if (palabras.includes(palabraSecreta)) {
        premioUsado = true; // una vez por charla
        escuchado = "";
        safeSend({ type: "robotCommand", cmd: "CMD_MAGIA" });
      }
    };

    const atenderFunciones = (calls: { id?: string; name?: string; args?: Record<string, unknown> }[]) => {
      const functionResponses = calls.map((call) => {
        if (call.name === "parar_musica") {
          safeSend({ type: "robotCommand", cmd: "CMD_PARAR" });
          return { id: call.id, name: call.name, response: { result: "música detenida" }, scheduling: "SILENT" as any };
        }
        const indice = efectos.indexOf(String(call.args?.efecto));
        let resultado = "efecto desconocido";
        let scheduling = "WHEN_IDLE";
        if (indice >= 0 && Date.now() - (ultimoUso[indice] ?? 0) < 10000) {
          resultado = "ese efecto acaba de sonar";
          scheduling = "SILENT";
        } else if (indice >= 0) {
          ultimoUso[indice] = Date.now();
          const cmd = `CMD_FX_${indice + 1}`;
          const frase = frases[indice] ?? "";
          safeSend({ type: "robotCommand", cmd: "CMD_SHOW" }); // cara al azar
          if (frase.startsWith?.("+")) {
            // Orden con música de fondo: suena ya y se corta al terminar la charla
            safeSend({ type: "backgroundSound", cmd });
            resultado = `La música de fondo ya suena. Hacé ahora esto: ${frase.slice(1)}. Cuando termine, llamá a parar_musica.`;
          } else if (frase.startsWith?.("*")) {
            safeSend({ type: "pendingEffect", cmd }); // remate al terminar de hablar
            resultado = `Hacé ahora esto: ${frase.slice(1)}. No menciones el sonido.`;
          } else if (frase) {
            safeSend({ type: "pendingEffect", cmd }); // suena cuando termina de hablar
            resultado = `Decí ahora esta frase, tal cual y sin agregar nada: "${frase}"`;
          } else {
            safeSend({ type: "robotCommand", cmd });
            resultado = "efecto reproducido";
            scheduling = "SILENT";
          }
        }
        return { id: call.id, name: call.name, response: { result: resultado }, scheduling: scheduling as any };
      });
      session?.sendToolResponse({ functionResponses });
    };

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanupSession = () => {
      if (isClosing) return;
      isClosing = true;
      isReady = false;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    };

    const dispatchToSession = (msg: ClientMessage) => {
      if (!session || isClosing) return;
      try {
        if (msg.type === "audio" && msg.data) {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "image" && msg.data) {
          session.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: msg.mimeType || "image/jpeg",
            },
          });
        } else if (msg.type === "text" && msg.text) {
          session.sendRealtimeInput({
            text: msg.text,
          });
        } else if (msg.type === "updateSystemInstruction" && msg.systemInstruction) {
          session.sendContextUpdate({
            systemInstruction: msg.systemInstruction,
          });
        } else if (msg.type === "stop") {
          cleanupSession();
          safeSend({ type: "stopped" });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Error enviando datos a Gemini Live";
        safeSend({ type: "error", message });
      }
    };

    clientWs.on("message", async (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        safeSend({ type: "error", message: "Mensaje WebSocket inválido" });
        return;
      }

      if (msg.type === "start") {
        if (session) {
          return;
        }
        if (!process.env.GEMINI_API_KEY) {
          safeSend({
            type: "error",
            message: "Falta GEMINI_API_KEY en el entorno del servidor (Settings > Secrets).",
          });
          clientWs.close();
          return;
        }

        try {
          const voiceName = msg.voiceName || "Puck";
          // La posición en la lista es el número de archivo: no se reordena
          efectos = (msg.efectos ?? []).map((e) => String(e).trim()).slice(0, 99);
          palabraSecreta = normalizar(String(msg.palabraSecreta ?? "").trim());
          frases = (msg.frases ?? []).map((f) => String(f).trim().slice(0, 200));
          const systemInstruction = msg.systemInstruction?.trim() || DEFAULT_SYSTEM_INSTRUCTION;

          session = await liveAi.live.connect({
            model: "gemini-4-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              systemInstruction,
              tools: crearHerramientas(efectos) as any,
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
            callbacks: {
              onopen: () => {
                // Connected to Gemini Live backend
              },
              onmessage: (message: LiveServerMessage) => {
                if (message.toolCall?.functionCalls) {
                  atenderFunciones(message.toolCall.functionCalls);
                }

                const content = message.serverContent;
                if (!content) return;

                if (content.inputTranscription?.text) {
                  revisarPalabraSecreta(content.inputTranscription.text);
                  safeSend({
                    type: "inputTranscript",
                    text: content.inputTranscription.text,
                  });
                }

                if (content.outputTranscription?.text) {
                  safeSend({
                    type: "outputTranscript",
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content.interrupted) {
                  safeSend({ type: "interrupted" });
                }

                if (content.turnComplete) {
                  safeSend({ type: "turnComplete" });
                }
              },
              onerror: (err: unknown) => {
                const errMsg =
                  err instanceof Error
                    ? err.message
                    : typeof err === "object" && err !== null && "message" in err
                      ? String((err as { message: unknown }).message)
                      : "Error en la conexión con Gemini Live";
                safeSend({ type: "error", message: errMsg });
              },
              onclose: (event: unknown) => {
                const reason =
                  typeof event === "object" && event !== null && "reason" in event
                    ? String((event as { reason: unknown }).reason)
                    : "";
                if (!isClosing) {
                  safeSend({
                    type: "closed",
                    reason: reason || "Sesión de Gemini Live cerrada",
                  });
                }
                isClosing = true;
                isReady = false;
                session = null;
              },
            },
          });

          if (isClosing) {
            try {
              session.close();
            } catch {
              // ignore
            }
            session = null;
            return;
          }

          isReady = true;
          safeSend({ type: "ready" });

          while (pendingMessages.length > 0) {
            const queued = pendingMessages.shift();
            if (queued) dispatchToSession(queued);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : "No se pudo iniciar Gemini Live";
          safeSend({ type: "error", message });
          cleanupSession();
        }
        return;
      }

      if (msg.type === "stop") {
        cleanupSession();
        safeSend({ type: "stopped" });
        return;
      }

      if (!isReady) {
        if (pendingMessages.length < 32) {
          pendingMessages.push(msg);
        }
        return;
      }

      dispatchToSession(msg);
    });

    clientWs.on("close", () => {
      cleanupSession();
    });

    clientWs.on("error", () => {
      cleanupSession();
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Rastaboti BLE & Live Lab server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
