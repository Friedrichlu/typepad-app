import { Link } from "./link.js";
import { encode, formatDuration, inspect } from "./text.js";
import { charKey, COMBOS, KEY, MOD, NAV_KEYS } from "./keys.js";
import { TEST_TEXT } from "./testtext.js";

const APP_VERSION = "2.0.0";
const $ = (id) => document.getElementById(id);
const link = new Link();

// ---------- Speicher ----------
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { showError("Der Browser konnte das nicht speichern."); return false; }
  },
};

// ---------- Meldungen ----------
const logLines = [];
function log(text) {
  logLines.unshift(`${new Date().toLocaleTimeString("de-DE")}  ${text}`);
  logLines.length = Math.min(logLines.length, 60);
  $("log").textContent = logLines.join("\n");
}
function showError(text) {
  $("notice").textContent = text ?? "";
  $("notice").hidden = !text;
  if (text) { log(text); $("notice").scrollIntoView({ block: "nearest" }); }
}

// ---------- Verbindung ----------
const supported = "bluetooth" in navigator;
function renderState() {
  const [title, hint, dot, button] = {
    idle: ["Nicht verbunden", "TypePad am PC einstecken, dann verbinden", "", "Verbinden"],
    connecting: ["Verbinde …", "Einen Moment", "wait", "Abbrechen"],
    pairing: ["Kopplung", "PIN vom Display eingeben", "wait", "Abbrechen"],
    ready: ["Bereit", link.usbReady ? "Cursor am PC ins Zielfeld setzen" : "Der PC nimmt gerade keine Eingaben an", link.usbReady ? "ready" : "wait", "Trennen"],
  }[link.state];
  $("stateTitle").textContent = title;
  $("stateHint").textContent = hint;
  $("dot").className = `dot ${dot}`;
  $("connect").textContent = button;
  $("connect").className = link.state === "idle" ? "primary" : "";
  $("connect").disabled = !supported;
  $("pairing").hidden = link.state !== "pairing";
  $("versions").textContent = `App ${APP_VERSION}${link.version ? ` · Firmware ${link.version}` : ""}`;
  renderControls();
}
function renderControls() {
  const usable = link.state === "ready" && !link.busy;
  $("send").disabled = !usable || !$("text").value;
  for (const b of document.querySelectorAll("[data-needs-link]")) b.disabled = !usable;
  $("charKey").disabled = !usable;
}

function explain(e) {
  if (e.code === "pairing") return "Kopplung nicht abgeschlossen. Hilfe dazu steht unter „Mehr“.";
  if (e.name === "NetworkError") return "TypePad nicht erreichbar. Steckt es am PC, und ist kein anderes Gerät verbunden?";
  return e.message;
}
async function connect(chooseNew = false) {
  showError();
  try {
    await link.connect({ chooseNew });
    await link.speed(store.get("typepad-speed", 4));
  } catch (e) {
    if (e.name !== "NotFoundError") showError(explain(e));   // NotFoundError: Auswahl abgebrochen
  }
}
$("connect").addEventListener("click", () => (link.state === "idle" ? connect() : link.disconnect()));
$("chooseNew").addEventListener("click", async () => {
  if (link.state !== "idle") link.disconnect();
  await connect(true);
});
link.addEventListener("state", renderState);
link.addEventListener("usb", renderState);
link.addEventListener("log", (e) => log(e.detail.text));

// ---------- Tippen ----------
let wakeLock = null, startedAt = 0;
async function typeText(text) {
  if (!text || link.busy) return;
  showError();
  const { missing } = inspect(text);
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* nicht erlaubt: egal */ }
  startedAt = Date.now();
  const job = link.type(encode(text));
  renderControls();
  try {
    await job;
    log(`Fertig getippt (${text.length} Zeichen).`);
    if (missing.length) showError(`Getippt, aber ohne diese Zeichen: ${missing.join(" ")}`);
    navigator.vibrate?.(40);
  } catch (e) {
    showError(e.code === "stopped" ? "Gestoppt. Der restliche Text wurde verworfen."
      : `Nicht vollständig getippt: ${explain(e)}`);
  } finally {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    renderControls();
  }
}
link.addEventListener("progress", ({ detail: { done, total } }) => {
  const active = total > 0;
  $("progress").hidden = !active;
  document.body.classList.toggle("typing", active);
  if (!active) return;
  $("progressBar").value = done / total;
  const elapsed = (Date.now() - startedAt) / 1000;
  const rest = done > 200 && done < total ? ` · noch ${formatDuration((elapsed / done) * (total - done))}` : "";
  $("progressText").textContent = `${Math.floor((done / total) * 100)} %${rest}`;
});
$("stop").addEventListener("click", () => link.stop().catch((e) => showError(explain(e))));

function renderText() {
  const text = $("text").value;
  const { replaced, missing } = inspect(text);
  const parts = [];
  if (text) parts.push(`${text.length} Zeichen`);
  if (replaced.length) parts.push(`werden vereinfacht: ${replaced.join(" ")}`);
  if (missing.length) parts.push(`nicht tippbar: ${missing.join(" ")}`);
  $("textInfo").textContent = parts.join(" · ");
  renderControls();
}
$("text").addEventListener("input", renderText);
$("send").addEventListener("click", () => typeText($("text").value + ($("enterAfter").checked ? "\n" : "")));
$("clear").addEventListener("click", () => { $("text").value = ""; renderText(); $("text").focus(); });
$("enterAfter").checked = store.get("typepad-enter", false);
$("enterAfter").addEventListener("change", (e) => store.set("typepad-enter", e.target.checked));

// ---------- Tasten ----------
let mods = 0;
function setMods(value) {
  mods = value;
  for (const b of $("mods").children) b.setAttribute("aria-pressed", String(Boolean(mods & Number(b.dataset.mod))));
}
async function press(mod, key) {
  try { await link.key(mod, key); }
  catch (e) { showError(explain(e)); throw e; }
}
function button(label, ariaLabel) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.dataset.needsLink = "";
  if (ariaLabel) b.setAttribute("aria-label", ariaLabel);
  return b;
}
// Gedrückt halten wiederholt die Taste, aber erst, wenn die vorige angekommen ist.
function repeating(b, action) {
  let held = 0;
  b.addEventListener("pointerdown", async (e) => {
    if (e.button) return;
    const id = ++held;
    const chosen = mods;
    setMods(0);
    try {
      await action(chosen);
      await new Promise((r) => setTimeout(r, 350));
      while (held === id && !b.disabled) { await action(chosen); await new Promise((r) => setTimeout(r, 40)); }
    } catch { /* schon gemeldet */ }
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(type, () => held++);
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  b.addEventListener("click", (e) => {            // Tastatur und Screenreader
    if (e.detail === 0) { const chosen = mods; setMods(0); action(chosen).catch(() => {}); }
  });
}
for (const [label, name] of [["Strg", "ctrl"], ["Umsch", "shift"], ["Alt", "alt"], ["AltGr", "altgr"], ["Super", "gui"]]) {
  const b = button(label, { shift: "Umschalt", gui: "Super, Windows-Taste" }[name]);
  b.dataset.mod = MOD[name];
  b.addEventListener("click", () => setMods(mods ^ MOD[name]));
  $("mods").append(b);
}
for (const [label, key, aria] of NAV_KEYS) {
  const b = button(label, aria);
  repeating(b, (m) => press(m, key));
  $("navKeys").append(b);
}
for (let i = 1; i <= 12; i++) {
  const b = button(`F${i}`);
  repeating(b, (m) => press(m, KEY[`f${i}`]));
  $("fKeys").append(b);
}
for (const c of COMBOS) {
  const b = button(c.label);
  const hint = document.createElement("small");
  hint.textContent = c.hint;
  b.append(hint);
  b.addEventListener("click", () => { setMods(0); press(c.mod, c.key).catch(() => {}); });
  $("combos").append(b);
}
$("charKey").addEventListener("input", (e) => {
  if (e.isComposing && !e.target.value) return;
  const ch = [...e.target.value].pop();
  e.target.value = "";
  if (!ch) return;
  const key = charKey(ch);
  if (key === null) return showError(`„${ch}“ geht nicht als Einzeltaste. Sende es über „Text“.`);
  const upper = ch !== ch.toLowerCase() && !mods ? MOD.shift : 0;
  press(mods | upper, key).catch(() => {});
  setMods(0);
});

// ---------- Bausteine ----------
const SNIPPETS = "typepad-snippets";                 // Format unverändert seit Version 1
const snippets = () => store.get(SNIPPETS, []);
const titleOf = (text) => text.trim().split("\n")[0].slice(0, 40) || "Ohne Namen";
function renderSnippets() {
  const list = snippets();
  $("snippetList").replaceChildren(...list.map((s, i) => {
    const li = document.createElement("li");
    const open = document.createElement("button");
    open.className = "open";
    open.setAttribute("aria-label", `${s.name} bearbeiten`);
    for (const t of [s.name, s.text.replace(/\s+/g, " ")]) {
      const span = document.createElement("span");
      span.textContent = t;
      open.append(span);
    }
    open.addEventListener("click", () => edit(i));
    const type = button("Tippen", `${s.name} tippen`);
    type.addEventListener("click", () => typeText(s.text));
    li.append(open, type);
    return li;
  }));
  if (!list.length) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "Noch keine Bausteine. Schreib unter „Text“ etwas und tippe auf „Merken“.";
    $("snippetList").append(li);
  }
  renderControls();
}
let editing = null;
function edit(index) {
  editing = index;
  const s = index === null ? { name: titleOf($("text").value), text: $("text").value } : snippets()[index];
  $("editorTitle").textContent = index === null ? "Neuer Baustein" : "Baustein bearbeiten";
  $("editName").value = s.name;
  $("editText").value = s.text;
  $("editDelete").hidden = index === null;
  $("editor").returnValue = "";
  $("editor").showModal();
}
$("editor").addEventListener("close", () => {
  const list = snippets(), action = $("editor").returnValue;
  if (action === "delete") list.splice(editing, 1);
  else if (action === "save" && $("editText").value) {
    const s = { name: $("editName").value.trim() || titleOf($("editText").value), text: $("editText").value };
    if (editing === null) list.unshift(s); else list[editing] = s;
  } else return;
  if (store.set(SNIPPETS, list)) renderSnippets();
});
$("saveSnippet").addEventListener("click", () => {
  if ($("text").value.trim()) edit(null); else showError("Das Textfeld ist leer.");
});

// ---------- Einstellungen ----------
const SPEEDS = [["Schnell", 4], ["Mittel", 12], ["Langsam", 35]];
function renderSpeed() {
  const current = store.get("typepad-speed", 4);
  $("speed").replaceChildren(...SPEEDS.map(([label, ms]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(ms === current));
    b.addEventListener("click", () => {
      store.set("typepad-speed", ms);
      renderSpeed();
      if (link.state === "ready") link.speed(ms).catch((e) => showError(explain(e)));
    });
    return b;
  }));
}
$("loadTest").addEventListener("click", () => { $("text").value = TEST_TEXT; renderText(); show("text"); });

// ---------- Ansichten ----------
function show(view) {
  for (const s of document.querySelectorAll(".view")) s.hidden = s.id !== `view-${view}`;
  for (const b of document.querySelectorAll(".tabs button")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => show(b.dataset.view));

renderSpeed(); renderSnippets(); renderText(); renderState(); show("text");
if (!supported) showError("Dieser Browser kann kein Web Bluetooth. Nimm Chrome, Edge oder Brave auf Android oder am PC (in Brave erst unter brave://flags aktivieren).");
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
