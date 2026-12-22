import { CapturedPhoto } from "../types/robot";

function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Tiempo de espera agotado al inicializar la cámara"));
    }, timeoutMs);

    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        cleanup();
        resolve();
      }
    };

    const onError = () => {
      cleanup();
      reject(new Error("Error al leer cuadro de video de la cámara"));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("error", onError);
    };

    if (video.readyState >= 2 && video.videoWidth > 0) {
      cleanup();
      resolve();
      return;
    }

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("error", onError);
  });
}

export async function captureSinglePhoto(
  facingMode: "user" | "environment",
  reason: string
): Promise<CapturedPhoto> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Este navegador o contexto no soporta acceso a cámara (getUserMedia).");
  }

  let stream: MediaStream | null = null;
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "true");

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });

    video.srcObject = stream;
    await video.play().catch(() => undefined);
    await waitForVideoReady(video);

    // Brief auto-exposure settle so Android camera frame is not dark
    await new Promise((r) => window.setTimeout(r, 180));

    const srcW = video.videoWidth || 640;
    const srcH = video.videoHeight || 480;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No se pudo crear el contexto 2D para capturar la foto.");
    }

    ctx.drawImage(video, 0, 0, targetW, targetH);

    const mimeType = "image/jpeg";
    const dataUrl = canvas.toDataURL(mimeType, 0.78);
    const base64 = dataUrl.split(",")[1] || "";
    const sizeKb = Math.round((base64.length * 3) / 4 / 1024);

    return {
      dataUrl,
      base64,
      mimeType,
      width: targetW,
      height: targetH,
      sizeKb,
      capturedAt: new Date().toLocaleTimeString("es-AR", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      reason,
    };
  } finally {
    // Always stop and release camera tracks immediately to save battery & prevent heat
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }
    video.srcObject = null;
  }
}
