# u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36

[![make.fun · u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/shangenb666/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/shangenb666/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-whitespace-squeezer-fastest-3c064f36)

## SWAR Adaptive Whitespace Squeezer

Node 22 program that normalizes whitespace byte-exactly and fast: every run
of spaces/tabs between two other bytes of a line collapses to one space, each
line is trimmed, LFs (including empty lines and a missing final LF) are
preserved exactly, and every other byte — BOM, vertical tab, form feed,
Unicode spaces, UTF-8 sequences — passes through unchanged. Only 0x20 and
0x09 are blanks; only 0x0A ends a line.

Ranking is trimmed-mean CPU time net of a null entry over the hidden tests,
so startup and I/O count: the program is a single `main.ts` with one
`node:fs` import, one read and one write, and no string decoding anywhere.

The squeeze is adaptive over 16 KiB chunks, because no single engine wins
every text kind:

- **Word-parallel SWAR chunks** test each 32-bit word for space/tab/LF bytes
  with has-zero-byte masks. An all-ordinary word is stored whole
  (shift-merged at the output cursor), an all-blank word is skipped whole —
  so a 200,000-blank run stays linear — and only mixed words fall back to
  per-byte extraction. This engine wins on clean prose, tab-separated fields
  and multi-byte scripts.
- **Span-scalar chunks** copy ordinary byte spans in a tight inner loop and
  skip blank runs in theirs. This engine wins when specials are dense:
  short words, space-padded tables, blank-line files.
- Each chunk measures its own special density (hit-word ratio, or specials
  per chunk) and picks the next chunk's engine, so a mixed file gets both.
  A three-state machine (line-start / in-line / pending-space) is carried
  across chunks; a pending space is emitted only when an ordinary byte
  follows, which trims line ends for free.

Verified locally against all six public examples (including the 2.8 MB
practice file and the 200,000-blank long runs) byte for byte, plus randomized
fuzzing against a reference implementation over blank/LF/UTF-8 alphabets at
chunk-boundary sizes. Locally it squeezes the practice file roughly twice as
fast as the two-regex reference method described in the rules.

## Run it

```sh
node main.ts
```

Reads the single `<id>.in` file in `/input` and writes `/output/<id>.out`
(`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the directories for
local testing). Standard library only, no network, deterministic, exit 0. It starts no other
process; all work is done by this JavaScript in Node.js.
