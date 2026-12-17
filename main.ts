import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Mask API keys, then emails, then card numbers, in that order, leaving
// every other byte untouched.
//
// The patterns name only ASCII characters and a match never contains a
// non-ASCII character, so the log is handled as latin1: each byte maps to
// one character and back, preserving UTF-8 bytes exactly. A non-ASCII byte
// is a non-word character for \b, just as the character it belongs to is.
//
// Keys and cards use the brief's regular expressions directly. Emails use
// a scanner instead: the email pattern backtracks over every word run in
// the log, while a match must contain "@", so the scanner jumps from one
// "@" to the next and expands around it. It reproduces the pattern
// /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g exactly, leftmost
// match first, resuming after each match:
//   - the local part is the maximal run of local characters before "@"
//     (a shorter one could only match the same "@" with the same domain);
//   - the domain part is a prefix of the maximal run of domain characters
//     after "@", ending in "." plus at least two letters; the pattern's
//     greedy domain takes the rightmost such dot, and the letters after
//     it are taken greedily;
//   - if no dot qualifies, no match uses this "@", and the search moves
//     past it (a later "@" may still match, starting after this one).

const LOCAL = new Uint8Array(256);
const DOMAIN = new Uint8Array(256);
const LETTER = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const alnum =
    (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  LOCAL[c] =
    alnum || c === 46 || c === 95 || c === 37 || c === 43 || c === 45 ? 1 : 0;
  DOMAIN[c] = alnum || c === 46 || c === 45 ? 1 : 0;
  LETTER[c] = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ? 1 : 0;
}

function maskEmails(s: string): string {
  const n = s.length;
  let out: string[] | null = null;
  let last = 0; // start of the not-yet-copied span
  let i = 0; // search resumes here (end of the previous match)
  for (;;) {
    const at = s.indexOf("@", i);
    if (at === -1) break;
    let start = at;
    while (start > i && LOCAL[s.charCodeAt(start - 1)]) start--;
    if (start === at) {
      i = at + 1;
      continue;
    }
    let domainEnd = at + 1;
    while (domainEnd < n && DOMAIN[s.charCodeAt(domainEnd)]) domainEnd++;
    let end = -1;
    for (let dot = domainEnd - 1; dot > at + 1; dot--) {
      if (s.charCodeAt(dot) !== 46) continue; // '.'
      let t = dot + 1;
      while (t < domainEnd && LETTER[s.charCodeAt(t)]) t++;
      if (t - dot >= 3) {
        end = t;
        break;
      }
    }
    if (end === -1) {
      i = at + 1;
      continue;
    }
    if (out === null) out = [];
    out.push(s.slice(last, start), "[EMAIL]");
    last = end;
    i = end;
  }
  if (out === null) return s;
  out.push(s.slice(last));
  return out.join("");
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const text = readFileSync(inDir + "/" + name, "latin1");
const masked = maskEmails(
  text.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, "[KEY]"),
).replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, "[CARD]");
writeFileSync(outDir + "/" + name.replace(/\.in$/, ".out"), masked, "latin1");
