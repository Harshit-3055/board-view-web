# Board View for the web

Point a camera at a board, sensor or module to find out what it is, see its pins and get projects you can build with the parts you own. This is the website version of the Board View iPhone app.

## What it does

- **Scan** with the camera or a photo. It recognizes 61 kinds of parts and reads the names printed on them. Pictures never leave the device.
- **Pin names** over your own board, from its edges and the direction of its print.
- **72 parts** with specs, pins and pinouts, and **18 projects** with a wiring map, steps and code.
- **My Parts** shows which projects are ready and which are one part away.
- **A wiring checker** compares each project with the limits of its parts and with its own code.
- **Gemini** plans other ideas, answers questions about parts and helps when a project doesn't work.
- **USB:** run code on a Raspberry Pi Pico and read any board's messages, in Chrome, Edge or Firefox on a computer.
- **Works offline** after the first visit, and can be installed like an app.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or later.

```sh
npm install
cp .env.example .env.local   # then add a Gemini key, if you want AI
npm run dev                  # http://localhost:3000
```

Browsers only allow the camera on `localhost` or over HTTPS, so to try it on a phone, put it online first.

## Put it online

1. Push this folder to a GitHub repository.
2. In [Vercel](https://vercel.com/new), import the repository. No settings need changing.
3. Under **Settings → Environment Variables**, add `GEMINI_API_KEY`, and `AI_ACCESS_CODE` to limit AI to people you invite.

Before you do, read [Licenses](#licenses).

**AI limits.** Google's free plan allows about 20 requests a day for each of the three models, shared by every visitor. A project uses one or two. The site allows 12 a day per visitor and 60 in total. On Vercel each server counts on its own, unless you add Upstash Redis.

## How it works

```mermaid
flowchart LR
    subgraph Browser
        A["Camera or photo"] --> B["Shapes<br/>YOLO11s"]
        A --> C["Printed names<br/>PaddleOCR"]
        B --> D["Merge"]
        C --> D
        D --> E["Part and pins"]
    end
    subgraph Server
        F["Limits and 18+ check"] --> G["Gemini"]
        G --> H["Wiring checker"]
    end
    E --> I["Projects"]
    I -- "only when you ask" --> F
    H --> I
```

| Folder | What's in it |
|---|---|
| `app/` | Pages and the three AI routes |
| `components/` | What's on screen |
| `lib/` | The rules: catalog, wiring checker, recognition, sharing, USB |
| `lib/vision/` | The scanner, which runs in web workers |
| `lib/server/` | Gemini and its limits. This code never reaches the browser |
| `data/`, `public/art/` | Exported from the iPhone app |
| `tools/` | Export from the app, shrink the model, copy the runtime |

**The scanner** uses the graphics chip through WebGPU and falls back to the processor. The model's weights are stored in 8 bits, so it's 9.7 MB instead of 38 MB. On 52 test photos it named the same part as the full model every time, with scores within 0.065.

**The app and the site agree.** `tools/sync-from-app.sh` copies the app's data and artwork, and records what the app's Swift code says about 3,218 circuits. The tests check that the site says exactly the same.

```sh
tools/sync-from-app.sh "$HOME/Desktop/Board View"   # after changing the app
```

## Tests

```sh
npm run check          # lint, types and the rules
npx playwright install chromium webkit
npm run build && npm run test:browser
```

The browser tests scan photos and a simulated camera, check every main page for accessibility, use the site offline and talk to a pretend Pico. They run in Chrome and in Safari's engine at iPhone size, and never call the real Gemini.

## Known limits

- Live scanning is slower than in the iPhone app, mostly on phones without WebGPU.
- Pin names need the whole board in the picture, from straight above.
- USB doesn't work in Safari or on iPhones, because they don't support it.
- My Parts and projects stay in one browser. They don't sync with the app.

## Licenses

No license has been chosen for this code yet. Settle these points before the site is public:

- The scanner model was trained by Shreya Singh with [Ultralytics YOLO11](https://ultralytics.com/license), which is AGPL-3.0. Ultralytics expects a public site that uses it to publish its source code under the same license. Ask Shreya for permission too.
- The licenses of some training photos haven't been checked. The iPhone app's README lists them.
- Google requires Gemini users to be 18 or older, and doesn't allow it on sites that younger people are likely to use.

PaddleOCR's models are Apache 2.0, and ONNX Runtime is MIT. Photo and pinout credits are on the site.
