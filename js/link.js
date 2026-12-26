// Bluetooth-Verbindung und Protokoll zum ESP (siehe README der Firmware).
const uuid = (n) => `6e40000${n}-b5a3-f393-e0a9-e50e24dcca9e`;
const CMD = { hello: 0, stop: 1, key: 2, speed: 3, total: 4 };
const CHUNK = 180;
const PAIR_TIMEOUT = 75000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class LinkError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Ereignisse: state {state}, progress {done,total}, usb {ready}, skip {char}, log {text}
export class Link extends EventTarget {
  state = "idle";                 // idle | connecting | pairing | ready
  busy = false;
  usbReady = true;
  version = null;

  #device = null; #text = null; #ctrl = null;
  #window = 8192; #sent = 0; #done = 0;
  #aborted = null;                // Grund, falls der laufende Auftrag abgebrochen wurde
  #waiters = new Set();
  #writes = Promise.resolve();    // GATT erlaubt nur einen Vorgang gleichzeitig
  #onDisconnect = () => this.#disconnected();

  #emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #log(text) { this.#emit("log", { text }); }
  #setState(s) { if (s !== this.state) { this.state = s; this.#emit("state", { state: s }); } }
  #wake() { for (const w of [...this.#waiters]) w(); }
  #change(timeout) {              // wartet auf die nächste Statusmeldung
    return new Promise((resolve) => {
      const finish = () => { clearTimeout(t); this.#waiters.delete(finish); resolve(); };
      const t = setTimeout(finish, timeout);
      this.#waiters.add(finish);
    });
  }

  #write(char, bytes) {
    const job = this.#writes.then(() => {
      if (!char || !this.#device?.gatt.connected) throw new LinkError("offline", "Keine Verbindung zum TypePad.");
      return char.writeValueWithResponse(bytes);
    });
    this.#writes = job.catch(() => {});
    return job;
  }

  async connect({ chooseNew = false } = {}) {
    if (this.state !== "idle") return;
    if (!this.#device || chooseNew) {
      this.#device?.removeEventListener("gattserverdisconnected", this.#onDisconnect);
      this.#device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [uuid(1)] }, { name: "ESP-TypePad" }],
        optionalServices: [uuid(1)],
      });
      this.#device.addEventListener("gattserverdisconnected", this.#onDisconnect);
    }
    this.#setState("connecting");
    const deadline = Date.now() + PAIR_TIMEOUT;
    try {
      // Beim ersten Koppeln trennen manche Systeme kurz die Verbindung: dann neu aufbauen.
      for (let attempt = 1; ; attempt++) {
        try { await this.#open(deadline); break; }
        catch (e) {
          this.#log(`Versuch ${attempt}: ${e.message}`);
          if (e.code === "firmware" || attempt >= 4 || Date.now() > deadline) throw e;
          await sleep(800);
        }
      }
      this.#setState("ready");
    } catch (e) {
      this.#device?.gatt.disconnect();
      this.#setState("idle");
      throw e;
    }
  }

  async #open(deadline) {
    const gatt = await this.#device.gatt.connect();
    const svc = await gatt.getPrimaryService(uuid(1));
    this.#text = await svc.getCharacteristic(uuid(2));
    try { this.#ctrl = await svc.getCharacteristic(uuid(4)); }
    catch { throw new LinkError("firmware", "Auf dem TypePad läuft noch die alte Firmware. Bitte Version 2 flashen."); }
    const stat = await svc.getCharacteristic(uuid(3));
    stat.addEventListener("characteristicvaluechanged", (e) => this.#status(e.target.value));
    await stat.startNotifications();

    this.version = null;
    this.#writes = Promise.resolve();
    let lastError = null;
    while (!this.version) {
      if (!gatt.connected) throw new LinkError("pairing", "Die Verbindung wurde beim Koppeln getrennt.");
      if (Date.now() > deadline) throw new LinkError("pairing", lastError?.message ?? "Zeit für die Kopplung abgelaufen.");
      const answered = this.#change(1500);
      try { await this.#write(this.#ctrl, Uint8Array.of(CMD.hello)); }
      catch (e) { lastError = e; this.#setState("pairing"); }   // noch nicht gekoppelt
      await answered;
      if (!this.version) this.#setState("pairing");
    }
  }

  disconnect() { this.#device?.gatt.disconnect(); }

  #disconnected() {
    this.#aborted ??= "offline";
    this.#text = this.#ctrl = null;
    this.version = null;
    this.#wake();
    if (this.state === "ready") { this.#setState("idle"); this.#log("Verbindung getrennt."); }
  }

  #status(value) {
    for (const line of new TextDecoder().decode(value).split("\n").filter(Boolean)) {
      const [word, a, b, c, d] = line.split(" ");
      if (word !== "PROG") this.#log(line);
      if (word === "READY") {
        this.#window = Number(b);
        this.#sent = this.#done = Number(c);
        this.usbReady = d !== "0";
        this.version = a;
        this.#emit("usb", { ready: this.usbReady });
      } else if (word === "PROG" || word === "DONE") {
        this.#done = Number(a);
      } else if (word === "STOPPED") {
        this.#aborted ??= "stopped";
      } else if (word === "FULL") {
        this.#aborted ??= "full";
      } else if (word === "USB") {
        this.usbReady = a === "1";
        this.#emit("usb", { ready: this.usbReady });
      } else if (word === "SKIP") {
        this.#emit("skip", { char: String.fromCodePoint(parseInt(a.slice(2), 16)) });
      }
    }
    this.#wake();
  }

  // Sendet Text und kehrt erst zurück, wenn er vollständig getippt ist.
  async type(bytes) {
    if (this.state !== "ready") throw new LinkError("offline", "Nicht verbunden.");
    if (this.busy) throw new LinkError("busy", "Es wird noch getippt.");
    this.busy = true;
    this.#aborted = null;
    const start = this.#sent, total = bytes.length;
    const check = () => {
      if (this.#aborted === "stopped") throw new LinkError("stopped", "Gestoppt.");
      if (this.#aborted === "full") throw new LinkError("full", "Puffer des TypePad übergelaufen.");
      if (this.#aborted) throw new LinkError("offline", "Verbindung verloren.");
    };
    const report = () => this.#emit("progress", { done: Math.min(total, Math.max(0, this.#done - start)), total });
    this.#emit("progress", { done: 0, total });
    try {
      // Für den Fortschritt auf dem Display; Firmware 2.0 ignoriert den Befehl.
      await this.#write(this.#ctrl, Uint8Array.of(CMD.total, total, total >> 8, total >> 16, total >> 24));
      for (let i = 0; i < total; i += CHUNK) {
        const part = bytes.slice(i, i + CHUNK);
        while (this.#sent + part.length - this.#done > this.#window) {   // nie mehr, als in den Puffer passt
          await this.#change(1000); check(); report();
        }
        check();
        // Kein Wiederholen bei Fehlern: Sonst würde Text doppelt getippt.
        await this.#write(this.#text, part);
        this.#sent += part.length;
        report();
      }
      while (this.#done < start + total) { await this.#change(1000); check(); report(); }
    } catch (e) {
      if (e.code !== "offline" && e.code !== "stopped" && this.#ctrl) await this.stop().catch(() => {});
      check();
      throw e;
    } finally {
      this.#emit("progress", { done: 0, total: 0 });
      if (this.state === "ready" && this.#sent !== this.#done) await this.#resync();
      this.busy = false;
    }
  }

  // Nach einem Abbruch verwirft der ESP den Rest; danach die Zähler neu abgleichen.
  async #resync() {
    await sleep(300);
    const answered = this.#change(1000);
    await this.#write(this.#ctrl, Uint8Array.of(CMD.hello)).catch(() => {});
    await answered;
  }

  stop() { return this.#write(this.#ctrl, Uint8Array.of(CMD.stop)); }
  key(mod, key, times = 1) { return this.#write(this.#ctrl, Uint8Array.of(CMD.key, mod, key, times)); }
  speed(ms) { return this.#write(this.#ctrl, Uint8Array.of(CMD.speed, ms)); }
}
