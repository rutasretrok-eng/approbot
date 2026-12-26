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

// Funciones que Gemini puede activar durante la charla (en cualquier idioma)
const ROBOT_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "tirar_burbujas",
        description:
          "Activa la máquina de burbujas del robot. Usala solo cuando una persona pida burbujas.",
      },
      {
        name: "reproducir_efecto",
        description:
          "Reproduce un efecto de sonido del robot: bocina (buzina), grito o risa. Usala solo cuando una persona lo pida.",
        parameters: {
          type: "OBJECT",
          properties: {
            efecto: { type: "STRING", enum: ["bocina", "grito", "risa"] },
          },
          required: ["efecto"],
        },
      },
    ],
  },
];
const EFECTOS: Record<string, string> = { bocina: "CMD_FX_1", grito: "CMD_FX_2", risa: "CMD_FX_3" };
const BURBUJAS_POR_CHARLA = 2;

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
    let burbujasUsadas = 0;
    let ultimaBurbujaMs = 0;

    // Atiende el pedido de Gemini: avisa a la app y le contesta a Gemini
    const atenderFunciones = (calls: { id?: string; name?: string; args?: Record<string, unknown> }[]) => {
      const functionResponses = calls.map((call) => {
        let resultado = "función desconocida";
        if (call.name === "tirar_burbujas") {
          if (burbujasUsadas >= BURBUJAS_POR_CHARLA) {
            resultado = "no se puede: ya se usaron todas las burbujas de esta charla";
          } else if (Date.now() - ultimaBurbujaMs < 5000) {
            resultado = "las burbujas ya están saliendo";
          } else {
            burbujasUsadas++;
            ultimaBurbujaMs = Date.now();
            safeSend({ type: "robotCommand", cmd: "CMD_BURBUJAS" });
            resultado = "burbujas activadas";
          }
        } else if (call.name === "reproducir_efecto") {
          const cmd = EFECTOS[String(call.args?.efecto)];
          if (cmd) {
            safeSend({ type: "robotCommand", cmd });
            resultado = "efecto reproducido";
          }
        }
        return { id: call.id, name: call.name, response: { result: resultado } };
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
              tools: ROBOT_TOOLS as any,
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
