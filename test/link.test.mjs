// Spielt das Protokoll gegen einen nachgebauten ESP durch.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Link } from "../js/link.js";

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

class FakeEsp {
  typed = []; pending = []; done = 0; overflow = 0; maxPending = 0; failAt = null; rejectAuth = 0; keys = [];
  constructor({ rate = 400 } = {}) {
    const esp = this;
    this.stat = new EventTarget();
    this.stat.startNotifications = async () => {};
    const text = { async writeValueWithResponse(b) {
      await tick(1);
      if (esp.failAt !== null && esp.typed.length + esp.pending.length >= esp.failAt) { esp.failAt = null; throw new Error("GATT-Fehler"); }
      esp.pending.push(...b);
      esp.maxPending = Math.max(esp.maxPending, esp.pending.length);
    } };
    const ctrl = { async writeValueWithResponse(b) {
      await tick(1);
      if (esp.rejectAuth-- > 0) throw new Error("GATT Error: Not authorized.");
      if (b[0] === 0) esp.say(`READY 2.0.0 1000 ${esp.done} 1`);
      if (b[0] === 1) { esp.done += esp.pending.length; esp.pending = []; esp.say("STOPPED"); esp.say(`DONE ${esp.done} 0`); }
      if (b[0] === 2) esp.keys.push([...b.slice(1)]);
      if (b[0] === 4) esp.total = new DataView(b.buffer).getUint32(1, true);
    } };
    const svc = { getCharacteristic: async (u) => ({ 2: text, 3: this.stat, 4: ctrl })[u[7]] };
    this.device = new EventTarget();
    this.device.gatt = {
      connected: false,
      connect: async () => { this.device.gatt.connected = true; return this.device.gatt; },
      getPrimaryService: async () => svc,
      disconnect: () => { this.device.gatt.connected = false; this.device.dispatchEvent(new Event("gattserverdisconnected")); },
    };
    this.timer = setInterval(() => {
      if (!this.pending.length) return;
      const part = this.pending.splice(0, rate);
      this.typed.push(...part); this.done += part.length;
      this.say(this.pending.length ? `PROG ${this.done}` : `DONE ${this.done} 0`);
    }, 5);
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { bluetooth: { requestDevice: async () => this.device } } });
  }
  say(s) {
    const e = new Event("characteristicvaluechanged");
    Object.defineProperty(e, "target", { value: { value: new TextEncoder().encode(s + "\n") } });
    this.stat.dispatchEvent(e);
  }
  end() { clearInterval(this.timer); }
}
const bytes = (n) => Uint8Array.from({ length: n }, (_, i) => 97 + (i % 26));

test("langer Text kommt vollständig an und überfüllt den Puffer nie", async () => {
  const esp = new FakeEsp(), link = new Link();
  await link.connect();
  await link.type(bytes(20000));
  assert.deepEqual(Uint8Array.from(esp.typed), bytes(20000));
  assert.equal(esp.total, 20000);
  assert.ok(esp.maxPending <= 1000, `Puffer: ${esp.maxPending}`);
  esp.end();
});
test("Schreibfehler: bricht ab, tippt nichts doppelt, danach wieder benutzbar", async () => {
  const esp = new FakeEsp(), link = new Link();
  await link.connect();
  esp.failAt = 1500;
  await assert.rejects(link.type(bytes(5000)));
  assert.deepEqual(Uint8Array.from(esp.typed), bytes(5000).slice(0, esp.typed.length));
  esp.typed = [];
  await link.type(bytes(300));
  assert.deepEqual(Uint8Array.from(esp.typed), bytes(300));
  esp.end();
});
test("Stopp verwirft den Rest, der nächste Text ist vollständig", async () => {
  const esp = new FakeEsp({ rate: 20 }), link = new Link();
  await link.connect();
  const job = assert.rejects(link.type(bytes(5000)), { code: "stopped" });
  await tick(60); await link.stop(); await job;
  assert.ok(esp.typed.length < 5000);
  esp.typed = [];
  await link.type(bytes(500));
  assert.deepEqual(Uint8Array.from(esp.typed), bytes(500));
  esp.end();
});
test("Kopplung: wartet auf die PIN und verbindet dann", async () => {
  const esp = new FakeEsp(), link = new Link(), states = [];
  esp.rejectAuth = 2;
  link.addEventListener("state", (e) => states.push(e.detail.state));
  await link.connect();
  assert.deepEqual(states, ["connecting", "pairing", "ready"]);
  esp.end();
});
test("Trennung beim Tippen wird gemeldet; doppeltes Senden wird abgewiesen", async () => {
  const esp = new FakeEsp({ rate: 5 }), link = new Link();
  await link.connect();
  const job = assert.rejects(link.type(bytes(3000)), { code: "offline" });
  await assert.rejects(link.type(bytes(5)), { code: "busy" });
  await tick(40); link.disconnect(); await job;
  assert.equal(link.state, "idle");
  esp.end();
});
