// Whitespace Squeezer: fastest Node 22 normalizer.
//
// Reads the single file in /input (<id>.in), writes /output/<id>.out.
// A blank is exactly space (0x20) or tab (0x09); a line ends exactly at LF
// (0x0A). Every blank run between two other bytes of a line becomes one space;
// a run at a line start or end is dropped; LFs are preserved exactly, with no
// trailing LF added. All other bytes (BOM, VT, FF, Unicode spaces, UTF-8
// sequences) pass through unchanged. Byte-exact, exit code 0.
//
// Method (ranked by trimmed-mean CPU time net of the null entry, so startup
// and I/O count too): one fs import, one read, one write, no string decode.
// The squeeze itself is adaptive over 16 KiB chunks:
//   - Word-parallel SWAR chunks: each 32-bit word is tested for space/tab/LF
//     bytes with the classic has-zero-byte mask; an all-ordinary word is
//     stored whole (shift-merged at the output cursor), an all-blank word is
//     skipped whole (200,000-blank runs stay linear), and only mixed words
//     fall back to per-byte extraction.
//   - Span-scalar chunks: ordinary byte spans are copied in a tight inner
//     loop and blank runs are skipped in theirs; this wins when specials are
//     dense (short words, padded tables, blank lines).
// Each chunk measures its own special density and picks the next chunk's
// engine, so mixed files get both. State is one of line-start / in-line /
// pending-space, carried across chunks; a pending space is emitted only when
// an ordinary byte follows, which trims line ends for free.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const entries = readdirSync(inputDir);
const name = entries.find((entry) => entry.endsWith('.in')) || entries[0];
const input = readFileSync(inputDir + '/' + name);
const n = input.length;
// Zero-filled: the SWAR shift-merge ORs into the partial output word.
const output = Buffer.alloc(n + 8);
let j = 0; // output cursor
let st = 0; // 0 = line start, 1 = in line, 2 = pending space
let i = 0; // input cursor

const canSwar = input.byteOffset % 4 === 0;
const words = canSwar ? new Uint32Array(input.buffer, input.byteOffset, Math.floor(n / 4)) : null;
const outWords = new Uint32Array(output.buffer, output.byteOffset, Math.floor((n + 8) / 4));
let useSwar = canSwar;

while (i < n) {
  const end = Math.min(n, i + 16384);
  if (useSwar) {
    let hits = 0;
    let counted = 0;
    const wordEnd = Math.floor(end / 4);
    for (let wi = Math.floor(i / 4); wi < wordEnd; wi++) {
      const w = words[wi];
      counted++;
      const x1 = w ^ 0x20202020; // space bytes become zero
      const x2 = w ^ 0x09090909; // tab bytes become zero
      const x3 = w ^ 0x0a0a0a0a; // LF bytes become zero
      const m1 = (x1 - 0x01010101) & ~x1;
      const m2 = (x2 - 0x01010101) & ~x2;
      if (((m1 | m2) & 0x80808080) === 0x80808080) {
        // All four bytes are blanks: one pending space at most.
        hits++;
        if (st === 1) st = 2;
        continue;
      }
      const hit = (m1 | m2 | ((x3 - 0x01010101) & ~x3)) & 0x80808080;
      if (hit === 0) {
        // All ordinary: store the whole word at the (possibly unaligned) cursor.
        if (st === 2) output[j++] = 32;
        st = 1;
        const shift = (j & 3) * 8;
        const idx = j >> 2;
        if (shift === 0) {
          outWords[idx] = w;
        } else {
          outWords[idx] |= w << shift;
          outWords[idx + 1] = w >>> (32 - shift);
        }
        j += 4;
        continue;
      }
      hits++;
      for (let k = 0; k < 4; k++) {
        const c = (w >> (k * 8)) & 255;
        if (c === 32 || c === 9) {
          if (st === 1) st = 2;
        } else if (c === 10) {
          st = 0;
          output[j++] = 10;
        } else {
          if (st === 2) output[j++] = 32;
          st = 1;
          output[j++] = c;
        }
      }
    }
    i = wordEnd * 4;
    while (i < end) {
      const c = input[i++];
      if (c === 32 || c === 9) {
        if (st === 1) st = 2;
      } else if (c === 10) {
        st = 0;
        output[j++] = 10;
      } else {
        if (st === 2) output[j++] = 32;
        st = 1;
        output[j++] = c;
      }
    }
    // Dense specials: the span engine handles the next chunk faster.
    if (counted > 0 && hits / counted > 0.55) useSwar = false;
  } else {
    let specials = 0;
    while (i < end) {
      const c = input[i];
      if (c === 32 || c === 9) {
        specials++;
        i++;
        while (i < end && (input[i] === 32 || input[i] === 9)) i++;
        if (st === 1) st = 2;
      } else if (c === 10) {
        specials++;
        output[j++] = 10;
        st = 0;
        i++;
      } else {
        if (st === 2) output[j++] = 32;
        st = 1;
        do {
          output[j++] = input[i++];
        } while (i < end && input[i] !== 32 && input[i] !== 9 && input[i] !== 10);
      }
    }
    // Sparse specials (under ~1 per 16 bytes): word-parallel wins again.
    if (canSwar && specials < 1000) useSwar = true;
  }
}

writeFileSync(outputDir + '/' + name.slice(0, -3) + '.out', output.subarray(0, j));
