# Clefmark

Learn to read sheet music. Open a photo, screenshot or PDF of printed music, then flip between the plain notes and **labels** showing each note's name (C, D, E… or Do Re Mi), coloured by letter. Quiz mode hides the labels until you tap a note to check yourself.

Scores you open are kept on the device (IndexedDB) in a **Scores** list, each remembering its page and any key you set by hand, so you can switch between pieces without uploading again. A **key signature guide** (tap the key in the status bar) explains the current piece's key and shows every key signature.

Everything runs in the browser (no server, works offline). Installable on iPhone via Share → Add to Home Screen.

## How it reads the music

`src/lib/omr/` is a small, dependency-free optical music reader that runs in a Web Worker:

1. **image.ts**: adaptive threshold, skew detection/correction, hole filling for hollow (half/whole) noteheads.
2. **staves.ts**: finds 5-line staves from thin horizontal strokes; guesses treble/bass clef.
3. **header.ts**: reads clef, key signature (counts ♯/♭) and time signature so notes start after them.
4. **notes.ts**: slides a notehead-shaped template along every line/space position, then rejects flags, beam ends, rests, sharps/naturals, and anything outside the staff without ledger lines.
5. **accidentals.ts**: finds ♯ ♭ ♮ signs in the bars, attaches each to the note on its right, finds barlines, and carries the accidental to later notes on the same line/space until the barline.
6. **pitch.ts**: staff position + clef + key signature (+ accidental) → note name.

### Known limitations

- Double sharps/flats aren't read, and an accidental tied over a barline isn't carried.
- The occasional beam junction gets a label; a few notes are missed.
- Handwritten music, very curved book pages and low-resolution photos won't read well.
- Alto clef is never auto-detected; tap a staff's clef badge in Labels view to change it.

## Development

```sh
npm install
npm run dev          # or dev:phone to open from your phone on the same Wi-Fi
npm test             # detector accuracy tests (synthetic pages + a real Bach score)
npm run check
npm run fixtures     # regenerate test-fixtures/ from engraved test pieces (Verovio)
IMG=page.png OUT=/tmp/overlay.png npm run overlay   # draw what the detector finds on any image
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.
