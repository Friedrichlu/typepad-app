// Deckt jede tippbare Zeichenklasse ab, Tottasten auch direkt vor Buchstaben.
export const TEST_TEXT = [
  "TP-TEST v2",
  "01 abcdefghijklmnopqrstuvwxyz",
  "02 ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "03 äöüÄÖÜß 0123456789",
  "04 !\"§$%&/()=?{[]}\\ ²³µ€@",
  "05 +*~#',;.:-_<>|°",
  "06 a^b ^a 2^8 `a `ls` x` y ^^ ``",
  "07 áéíóúý àèìòù âêîôû ÁÉÍÓÚÝ ÀÈÌÒÙ ÂÊÎÔÛ",
  "08 tab\tnach-tab",
  "Ende",
].join("\n") + "\n";
