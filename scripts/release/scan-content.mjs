// Matching and content decoding for scan-terms.mjs.
// Text is squashed (case, diacritics and every run of non-alphanumerics folded)
// so a term matches across words, punctuation and line breaks. Binary files,
// UTF-16 text, gzip, zip and zlib streams are decoded and matched too.
import zlib from 'node:zlib';

export const MAX_BYTES = 50 * 1024 * 1024;
const MAX_DEPTH = 6;

export function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const squashRegex = (text) => normalize(text).replace(/[^\p{L}\p{N}]+/gu, ' ');
const foldCache = new Map();
const bmpFold = new Array(65536);

// Same result as squashRegex, but a single pass that is fast on large files.
export function squash(text, asciiOnly = false) {
  const n = text.length;
  let out = new Uint16Array(n + 16);
  let o = 0;
  let space = true;
  for (let i = 0; i < n; i++) {
    let c = text.charCodeAt(i);
    if (c < 128) {
      if (c >= 65 && c <= 90) c += 32;
      if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
        out[o++] = c;
        space = false;
      } else if (!space) {
        out[o++] = 32;
        space = true;
      }
      continue;
    }
    if (asciiOnly) {
      if (!space) out[o++] = 32;
      space = true;
      continue;
    }
    let folded;
    const isHigh = c >= 0xd800 && c <= 0xdbff && i + 1 < n;
    const d = isHigh ? text.charCodeAt(i + 1) : 0;
    if (isHigh && d >= 0xdc00 && d <= 0xdfff) {
      const key = text[i] + text[++i];
      folded = foldCache.get(key);
      if (folded === undefined) foldCache.set(key, (folded = squashRegex(key)));
    } else {
      folded = bmpFold[c];
      if (folded === undefined) bmpFold[c] = folded = squashRegex(String.fromCharCode(c));
    }
    if (o + folded.length + 1 > out.length) {
      const bigger = new Uint16Array(out.length * 2 + folded.length + 16);
      bigger.set(out);
      out = bigger;
    }
    if (folded === ' ') {
      if (!space) out[o++] = 32;
      space = true;
    } else {
      for (let k = 0; k < folded.length; k++) out[o++] = folded.charCodeAt(k);
      if (folded.length) space = false;
    }
  }
  return Buffer.from(out.buffer, 0, o * 2).toString('utf16le');
}

// Entries starting with `*` match anywhere; others only as whole words.
export function compileTerm(raw) {
  const substring = raw.startsWith('*');
  const label = substring ? raw.slice(1) : raw;
  const needle = squash(label).trim();
  if (!needle) throw new Error('A term that is empty after normalization is refused');
  return { label, needle, substring };
}

// Plain terms match whole words; `*` terms match anywhere.
export function matches(squashed, { needle, substring }) {
  const hay = ` ${squashed} `;
  return hay.includes(substring ? needle : ` ${needle} `);
}

const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", shy: '', zwnj: '', zwj: '' };

const codePoint = (n) => {
  try {
    return String.fromCodePoint(n);
  } catch {
    return ' ';
  }
};

// Decodes JS/JSON escapes, percent-encoding and HTML entities. Anything else
// that is escaped, or an unknown entity, becomes a separator.
export function decodeEscapes(text) {
  let t = text;
  for (let pass = 0; pass < 3; pass++) {
    const next = t
      .replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
        const bytes = Buffer.from(run.replace(/%/g, ''), 'hex');
        const utf8 = bytes.toString('utf8');
        return utf8.includes('\ufffd') ? bytes.toString('latin1') : utf8;
      })
      .replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (_m, a, b, c) => codePoint(parseInt(a ?? b ?? c, 16)))
      .replace(/\\([nrtfvb0])/g, ' ')
      .replace(/\\(.)/gs, (_m, ch) => ch)
      .replace(/&#x([0-9a-f]{1,6});|&#(\d{1,7});/gi, (_m, h, d) => codePoint(h ? parseInt(h, 16) : Number(d)))
      .replace(/&([a-z][a-z0-9]{1,9});/gi, (_m, name) => {
        const accent = /^([a-z])(?:acute|grave|circ|uml|tilde|cedil|caron|breve|ring|slash)$/i.exec(name);
        if (accent) return accent[1];
        return NAMED[name.toLowerCase()] ?? ' ';
      });
    if (next === t) break;
    t = next;
  }
  return t;
}

const finding = (path, term, kind) => ({ path, term, kind });

function utf16Views(buf) {
  const views = [];
  for (const off of [0, 1]) {
    const part = buf.subarray(off);
    views.push(part.toString('utf16le'));
    const even = Buffer.from(part.subarray(0, part.length - (part.length % 2)));
    views.push(even.swap16().toString('utf16le'));
  }
  return views;
}

function textFindings(buf, terms, path, kind = 'content') {
  const utf8 = buf.toString('utf8');
  const binary = buf.includes(0) || utf8.includes('\ufffd');
  // [text, ascii-only folding, may hold escapes]
  const views = [[utf8, false, true]];
  if (binary) {
    const latin1 = buf.toString('latin1');
    views.push([latin1, true, true], [latin1, false, false]);
    for (const v of utf16Views(buf)) views.push([v, false, false]);
  }
  const out = [];
  const pending = new Set(terms);
  const check = (text, ascii) => {
    const s = squash(text, ascii);
    for (const t of pending) {
      if (matches(s, t)) {
        out.push(finding(path, t.label, kind));
        pending.delete(t);
      }
    }
  };
  for (const [text, ascii, escapes] of views) {
    if (pending.size === 0) break;
    check(text, ascii);
    if (escapes && pending.size && /[\\%&]/.test(text)) {
      const decoded = decodeEscapes(text);
      if (decoded !== text) check(decoded, ascii);
    }
  }
  return { out, binary };
}

export function findEocd(buf) {
  const from = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= from; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function zipEntries(buf, path, out) {
  const eocd = findEocd(buf);
  if (eocd === -1) {
    out.push(finding(path, '-', 'unscannable'));
    return [];
  }
  const count = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || pos === 0xffffffff) {
    out.push(finding(path, '-', 'unscannable'));
    return [];
  }
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
      out.push(finding(path, '-', 'unscannable'));
      break;
    }
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const csize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    entries.push({ name, flags, method, csize, local });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function zipData(buf, e) {
  if (e.flags & 1) throw new Error('encrypted');
  if (buf.readUInt32LE(e.local) !== 0x04034b50) throw new Error('bad header');
  const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const raw = buf.subarray(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_BYTES });
  throw new Error('method');
}

// `strict` decodes to the end of the stream, `partial` keeps what a cut stream holds.
// In a chunk (raw) a cut stream cannot be read to its end, so it is unscannable.
function tryStream(strict, partial, terms, label, depth, out, raw) {
  const scan = (data) => data.length && scanBuffer(data, terms, label, depth + 1, out);
  try {
    scan(raw ? strict() : partial());
  } catch (e) {
    // Garbage that only looks like a stream is ignored; a stream that is too big or cut is not.
    if (e && e.code === 'ERR_BUFFER_TOO_LARGE') out.push(finding(label, '-', 'unscannable'));
    if (raw && e && e.code === 'Z_BUF_ERROR') {
      out.push(finding(label, '-', 'unscannable'));
      try {
        scan(partial());
      } catch {
        // Nothing readable in the cut stream.
      }
    }
  }
}

// Looks for zlib and gzip streams anywhere in a binary file (PDF, PNG, fonts,
// installers). Raw deflate without a header cannot be detected and is not scanned.
// `raw.skipFrom`: streams starting at or after it belong to the next overlapping chunk.
function inflateStreams(buf, terms, path, depth, out, raw) {
  const skipFrom = raw ? raw.skipFrom : Infinity;
  const base = { maxOutputLength: MAX_BYTES };
  const cut = { ...base, finishFlush: zlib.constants.Z_SYNC_FLUSH };
  for (let i = buf.indexOf(0x78); i !== -1 && i < buf.length - 2 && i < skipFrom; i = buf.indexOf(0x78, i + 1)) {
    const b = buf[i + 1];
    if ((b !== 0x01 && b !== 0x5e && b !== 0x9c && b !== 0xda) || (0x78 * 256 + b) % 31) continue;
    const part = buf.subarray(i);
    tryStream(() => zlib.inflateSync(part, base), () => zlib.inflateSync(part, cut), terms, `${path}!zlib@${i}`, depth, out, raw);
  }
  const magic = Buffer.from([0x1f, 0x8b, 0x08]);
  for (let i = buf.indexOf(magic, 1); i !== -1 && i < skipFrom; i = buf.indexOf(magic, i + 1)) {
    const part = buf.subarray(i);
    tryStream(() => zlib.gunzipSync(part, base), () => zlib.gunzipSync(part, cut), terms, `${path}!gzip@${i}`, depth, out, raw);
  }
}

// Scans bytes (and anything compressed inside them); pushes findings into `out`.
// `raw`: a chunk of a big file ({ skipFrom }); archives are not parsed, cut streams fail.
export function scanBuffer(buf, terms, path, depth = 0, out = [], raw = false) {
  if (depth > MAX_DEPTH) {
    out.push(finding(path, '-', 'unscannable'));
    return out;
  }
  const { out: found, binary } = textFindings(buf, terms, path);
  out.push(...found);
  const sub = (data, label) => scanBuffer(data, terms, `${path}!${label}`, depth + 1, out);

  if (raw) {
    if (binary) inflateStreams(buf, terms, path, depth, out, raw);
  } else if (path.endsWith('.br')) {
    try {
      sub(zlib.brotliDecompressSync(buf, { maxOutputLength: MAX_BYTES }), 'brotli');
    } catch {
      out.push(finding(path, '-', 'unscannable'));
    }
  } else if (buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      sub(zlib.gunzipSync(buf, { maxOutputLength: MAX_BYTES }), 'gunzip');
    } catch {
      out.push(finding(path, '-', 'unscannable'));
    }
  } else if (buf.subarray(0, 3).toString('latin1') === 'BZh' || buf.subarray(0, 6).equals(Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0])) || buf.subarray(0, 4).equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]))) {
    out.push(finding(path, '-', 'unscannable'));
  } else if (buf.length >= 22 && (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])) || findEocd(buf) !== -1)) {
    for (const e of zipEntries(buf, path, out)) {
      const inner = `${path}!/${e.name}`;
      const s = squash(e.name);
      for (const t of terms) if (matches(s, t)) out.push(finding(inner, t.label, 'name'));
      if (e.name.endsWith('/')) continue;
      try {
        scanBuffer(zipData(buf, e), terms, inner, depth + 1, out);
      } catch {
        out.push(finding(inner, '-', 'unscannable'));
      }
    }
  } else if (binary) {
    inflateStreams(buf, terms, path, depth, out);
  }
  return out;
}
