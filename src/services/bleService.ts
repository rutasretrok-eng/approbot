export const HM10_SERVICE_UUID = "0000ffe0-0000-1000-8000-00805f9b34fb";
export const HM10_CHARACTERISTIC_UUID = "0000ffe1-0000-1000-8000-00805f9b34fb";

interface BleRemoteGATTCharacteristic {
  value?: DataView;
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
  };
  startNotifications(): Promise<BleRemoteGATTCharacteristic>;
  stopNotifications(): Promise<BleRemoteGATTCharacteristic>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValue?(value: BufferSource): Promise<void>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

interface BleRemoteGATTService {
  getCharacteristic(characteristic: string): Promise<BleRemoteGATTCharacteristic>;
}

interface BleRemoteGATTServer {
  connected: boolean;
  connect(): Promise<BleRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(service: string): Promise<BleRemoteGATTService>;
}

interface BleDevice {
  id: string;
  name?: string;
  gatt?: BleRemoteGATTServer;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice(options: {
      filters?: Array<{ services?: string[]; namePrefix?: string }>;
      optionalServices?: string[];
      acceptAllDevices?: boolean;
    }): Promise<BleDevice>;
  };
}

export interface BleCallbacks {
  onCommand: (command: string) => void;
  onDisconnected: (reason?: string) => void;
  onLog: (direction: "RX" | "TX" | "SYS", text: string) => void;
}

export class Hm10BleService {
  private device: BleDevice | null = null;
  private characteristic: BleRemoteGATTCharacteristic | null = null;
  private rxBuffer = "";
  private writeQueue: Promise<void> = Promise.resolve();
  private decoder = new TextDecoder("utf-8");
  private encoder = new TextEncoder();
  private callbacks: BleCallbacks;
  private charListener: ((event: Event) => void) | null = null;
  private disconnectListener: ((event: Event) => void) | null = null;

  constructor(callbacks: BleCallbacks) {
    this.callbacks = callbacks;
  }

  static isSupported(): boolean {
    if (typeof navigator === "undefined") return false;
    return Boolean((navigator as NavigatorWithBluetooth).bluetooth);
  }

  isConnected(): boolean {
    return Boolean(this.device?.gatt?.connected && this.characteristic);
  }

  getDeviceName(): string {
    return this.device?.name || "HM-10";
  }

  async connect(): Promise<string> {
    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      throw new Error(
        "Web Bluetooth no está disponible en este navegador. Usá Chrome en Android o Desktop sobre HTTPS."
      );
    }

    this.disconnect(true);

    const device = await nav.bluetooth.requestDevice({
      filters: [
        { services: [HM10_SERVICE_UUID] },
        { namePrefix: "HMSoft" },
        { namePrefix: "HM-10" },
        { namePrefix: "BT05" },
        { namePrefix: "MLT-" },
      ],
      optionalServices: [HM10_SERVICE_UUID],
    });

    this.device = device;
    this.disconnectListener = () => {
      this.cleanupReferences();
      this.callbacks.onDisconnected("Conexión Bluetooth BLE perdida");
    };
    device.addEventListener("gattserverdisconnected", this.disconnectListener);

    if (!device.gatt) {
      throw new Error("El dispositivo seleccionado no expone servidor GATT.");
    }

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(HM10_SERVICE_UUID);
    const char = await service.getCharacteristic(HM10_CHARACTERISTIC_UUID);
    this.characteristic = char;

    this.charListener = (event: Event) => {
      const target = event.target as unknown as BleRemoteGATTCharacteristic;
      if (!target?.value) return;
      const chunk = this.decoder.decode(target.value);
      this.handleIncomingChunk(chunk);
    };

    char.addEventListener("characteristicvaluechanged", this.charListener);
    await char.startNotifications();

    const name = device.name || "HM-10";
    this.callbacks.onLog("SYS", `Conectado a ${name} (FFE0/FFE1)`);
    return name;
  }

  private handleIncomingChunk(chunk: string) {
    this.rxBuffer += chunk;
    const parts = this.rxBuffer.split(/[\r\n]+/);
    // Keep incomplete tail in buffer
    this.rxBuffer = parts.pop() ?? "";

    for (const raw of parts) {
      const cmd = raw.trim();
      if (!cmd) continue;
      this.callbacks.onLog("RX", cmd);
      this.callbacks.onCommand(cmd.toUpperCase());
    }
  }

  sendCommand(command: string): Promise<void> {
    const payload = command.endsWith("\n") ? command : `${command}\n`;

    if (!this.isConnected() || !this.characteristic) {
      return Promise.resolve();
    }

    this.writeQueue = this.writeQueue
      .then(async () => {
        if (!this.characteristic || !this.device?.gatt?.connected) return;
        const bytes = this.encoder.encode(payload);
        // HM-10 MTU is 20 bytes per write
        for (let offset = 0; offset < bytes.length; offset += 20) {
          const slice = bytes.slice(offset, offset + 20);
          if (
            this.characteristic.properties?.writeWithoutResponse &&
            this.characteristic.writeValueWithoutResponse
          ) {
            await this.characteristic.writeValueWithoutResponse(slice);
          } else if (this.characteristic.writeValueWithResponse) {
            await this.characteristic.writeValueWithResponse(slice);
          } else if (this.characteristic.writeValue) {
            await this.characteristic.writeValue(slice);
          }
        }
        this.callbacks.onLog("TX", payload.trim());
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : "Error enviando por BLE";
        this.callbacks.onLog("SYS", `Error TX BLE: ${msg}`);
      });

    return this.writeQueue;
  }

  disconnect(silent = false) {
    const wasConnected = this.isConnected();
    try {
      if (this.device?.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    } catch {
      // ignore
    }
    this.cleanupReferences();
    if (wasConnected && !silent) {
      this.callbacks.onDisconnected("Desconectado manualmente");
    }
  }

  private cleanupReferences() {
    if (this.characteristic && this.charListener) {
      try {
        this.characteristic.removeEventListener("characteristicvaluechanged", this.charListener);
      } catch {
        // ignore
      }
    }
    if (this.device && this.disconnectListener) {
      try {
        this.device.removeEventListener("gattserverdisconnected", this.disconnectListener);
      } catch {
        // ignore
      }
    }
    this.characteristic = null;
    this.charListener = null;
    this.disconnectListener = null;
    this.rxBuffer = "";
  }
}
