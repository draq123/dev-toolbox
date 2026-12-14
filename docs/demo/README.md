# Demo recording

`demo.gif` is the README's five-second demo. It is generated from real output of
`env-sync` (tool 01), not hand-drawn.

## How it was made

1. `terminal.html` renders a deterministic 1520×812 terminal frame for any
   `?f=<n>` (10 fps). It reproduces the captured run with the fixture path
   shortened to `~/acme-api` and Windows path separators normalized to `/`.
2. Each frame is captured in a browser at 760×406 (`maxWidth: 760`) and saved
   as `000.png` … `042.png` in a scratch directory.
3. `scripts/make-demo-gif.mjs` decodes the PNGs with `node:zlib`, builds a
   256-colour palette with median cut, and writes the looping GIF with its own
   LZW encoder. No `ffmpeg`, ImageMagick, sharp or VHS needed.

```bash
node scripts/make-demo-gif.mjs --frames /path/to/frames --out docs/demo/demo.gif --fps 10
```

`node --test` covers the PNG decoder, the resize step, palette construction and
an animated-GIF round trip.

## Re-recording

The output in `terminal.html` is a snapshot of the real command:

```bash
env-sync . --generate
```

on a fixture with three missing variables and one unused one. When the tool's
wording changes, update the `OUT` array in `terminal.html`, capture the frames
again, rerun the command above, and replace `demo.gif`.
