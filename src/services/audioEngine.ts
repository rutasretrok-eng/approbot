export interface AudioEngineCallbacks {
  onMicPcmBase64: (base64: string, rmsLevel: number) => void;
  onPlaybackStart: () => void;
  onPlaybackEnd: () => void;
  onError: (message: string) => void;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export class RobotAudioEngine {
  private callbacks: AudioEngineCallbacks;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isPlaying = false;
  private serverTurnComplete = false;
  private micActive = false;

  constructor(callbacks: AudioEngineCallbacks) {
    this.callbacks = callbacks;
  }

  async ensurePlaybackReady(): Promise<void> {
    if (!this.outputCtx || this.outputCtx.state === "closed") {
      this.outputCtx = new AudioContext({ sampleRate: 24000 });
    }
    if (this.outputCtx.state === "suspended") {
      await this.outputCtx.resume();
    }
  }

  async startMicrophone(): Promise<void> {
    if (this.micActive) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("El navegador no soporta captura de micrófono.");
    }

    await this.ensurePlaybackReady();

    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
      video: false,
    });

    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    if (this.inputCtx.state === "suspended") {
      await this.inputCtx.resume();
    }

    this.micSource = this.inputCtx.createMediaStreamSource(this.micStream);
    this.micProcessor = this.inputCtx.createScriptProcessor(2048, 1, 1);

    // Connect through a zero-gain node so audio graph stays active without local mic monitoring feedback
    this.silentGain = this.inputCtx.createGain();
    this.silentGain.gain.value = 0;

    this.micProcessor.onaudioprocess = (event) => {
      if (!this.micActive || !this.inputCtx) return;
      const raw = event.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < raw.length; i++) {
        sumSquares += raw[i] * raw[i];
      }
      const rms = Math.sqrt(sumSquares / raw.length);
      const resampled = downsampleTo16k(raw, this.inputCtx.sampleRate);
      const base64 = float32ToPcm16Base64(resampled);
      this.callbacks.onMicPcmBase64(base64, rms);
    };

    this.micSource.connect(this.micProcessor);
    this.micProcessor.connect(this.silentGain);
    this.silentGain.connect(this.inputCtx.destination);
    this.micActive = true;
  }

  stopMicrophone(): void {
    this.micActive = false;
    if (this.micProcessor) {
      this.micProcessor.onaudioprocess = null;
      try {
        this.micProcessor.disconnect();
      } catch {
        // ignore
      }
      this.micProcessor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // ignore
      }
      this.silentGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.micStream = null;
    }
    if (this.inputCtx) {
      this.inputCtx.close().catch(() => undefined);
      this.inputCtx = null;
    }
  }

  enqueueOutputAudio(base64Pcm24k: string): void {
    if (!this.outputCtx || this.outputCtx.state === "closed") {
      this.outputCtx = new AudioContext({ sampleRate: 24000 });
    }
    if (this.outputCtx.state === "suspended") {
      this.outputCtx.resume().catch(() => undefined);
    }

    const samples = pcm16Base64ToFloat32(base64Pcm24k);
    if (samples.length === 0) return;

    const audioBuffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.getChannelData(0).set(samples);

    const source = this.outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.serverTurnComplete = false;
    const wasIdle = !this.isPlaying;
    this.isPlaying = true;
    this.activeSources.add(source);

    if (wasIdle) {
      this.callbacks.onPlaybackStart();
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.serverTurnComplete && this.isPlaying) {
        this.isPlaying = false;
        this.nextStartTime = 0;
        this.callbacks.onPlaybackEnd();
      }
    };

    source.start(startAt);
  }

  markServerTurnComplete(): void {
    this.serverTurnComplete = true;
    if (this.activeSources.size === 0 && this.isPlaying) {
      this.isPlaying = false;
      this.nextStartTime = 0;
      this.callbacks.onPlaybackEnd();
    }
  }

  stopPlayback(notifyEnd = true): void {
    const wasPlaying = this.isPlaying;
    this.serverTurnComplete = false;
    this.isPlaying = false;
    this.nextStartTime = 0;

    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();

    if (wasPlaying && notifyEnd) {
      this.callbacks.onPlaybackEnd();
    }
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  dispose(): void {
    this.stopMicrophone();
    this.stopPlayback(false);
    if (this.outputCtx) {
      this.outputCtx.close().catch(() => undefined);
      this.outputCtx = null;
    }
  }
}
