/**
 * JSONC (a wrangler or Knip config) parsed: comments and trailing commas taken out, strings left alone.
 * @param {string} text
 * @returns {any}
 */
export function parseJsonc(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
    } else if (c === "}" || c === "]") {
      // A comma before a closer is dropped here, where the strings are already set apart.
      const kept = out.trimEnd();
      if (kept.endsWith(",")) out = kept.slice(0, -1) + out.slice(kept.length);
      out += c;
    } else out += c;
  }
  return JSON.parse(out);
}
