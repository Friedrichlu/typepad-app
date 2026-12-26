// USB-HID-Tastencodes. Buchstaben nach deutscher Belegung: Y und Z sind vertauscht.
export const MOD = { ctrl: 0x01, shift: 0x02, alt: 0x04, gui: 0x08, altgr: 0x40 };

export const KEY = {
  enter: 0x28, esc: 0x29, backspace: 0x2a, tab: 0x2b, space: 0x2c,
  print: 0x46, insert: 0x49, home: 0x4a, pgup: 0x4b, del: 0x4c, end: 0x4d, pgdn: 0x4e,
  right: 0x4f, left: 0x50, down: 0x51, up: 0x52, menu: 0x65,
};
for (let i = 1; i <= 12; i++) KEY[`f${i}`] = 0x39 + i;

export function charKey(ch) {
  const c = ch.toLowerCase();
  if (/^[a-z]$/.test(c)) {
    const us = c === "y" ? "z" : c === "z" ? "y" : c;
    return 0x04 + us.charCodeAt(0) - 97;
  }
  if (/^[1-9]$/.test(c)) return 0x1e + Number(c) - 1;
  return { "0": 0x27, "+": 0x30, "-": 0x38, ",": 0x36, ".": 0x37, "#": 0x31, "<": 0x64,
           "ä": 0x34, "ö": 0x33, "ü": 0x2f, "ß": 0x2d, " ": 0x2c }[c] ?? null;
}

const combo = (label, mod, key, hint) => ({ label, mod, key, hint });
const { ctrl, shift, alt, gui } = MOD;

export const NAV_KEYS = [
  ["Esc", KEY.esc], ["Tab", KEY.tab], ["Pos1", KEY.home], ["Ende", KEY.end],
  ["Bild ↑", KEY.pgup], ["↑", KEY.up, "Pfeil hoch"], ["Bild ↓", KEY.pgdn], ["⌫", KEY.backspace, "Rücktaste"],
  ["←", KEY.left, "Pfeil links"], ["↓", KEY.down, "Pfeil runter"], ["→", KEY.right, "Pfeil rechts"], ["Entf", KEY.del],
  ["Einfg", KEY.insert], ["Druck", KEY.print], ["Leer", KEY.space, "Leertaste"], ["Enter", KEY.enter],
];

export const COMBOS = [
  combo("Kopieren", ctrl, charKey("c"), "Strg+C"),
  combo("Einfügen", ctrl, charKey("v"), "Strg+V"),
  combo("Ausschneiden", ctrl, charKey("x"), "Strg+X"),
  combo("Rückgängig", ctrl, charKey("z"), "Strg+Z"),
  combo("Wiederholen", ctrl, charKey("y"), "Strg+Y"),
  combo("Alles markieren", ctrl, charKey("a"), "Strg+A"),
  combo("Speichern", ctrl, charKey("s"), "Strg+S"),
  combo("Suchen", ctrl, charKey("f"), "Strg+F"),
  combo("Fenster wechseln", alt, KEY.tab, "Alt+Tab"),
  combo("Fenster schließen", alt, KEY.f4, "Alt+F4"),
  combo("Terminal kopieren", ctrl | shift, charKey("c"), "Strg+Umschalt+C"),
  combo("Terminal einfügen", ctrl | shift, charKey("v"), "Strg+Umschalt+V"),
  combo("Sperren", gui, charKey("l"), "Super+L"),
  combo("Anmeldemenü", ctrl | alt, KEY.del, "Strg+Alt+Entf"),
];
