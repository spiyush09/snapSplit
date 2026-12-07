---
title: SnapSplit
emoji: 🧾
colorFrom: yellow
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---
# SnapSplit

Snap a restaurant bill, tap who had what, everyone pays exactly their share — GST included.

**Live demo:** _coming soon_ (Hugging Face Spaces link goes here)

## Screenshots

| Landing                                       | Home                               | Review                                                   |
| --------------------------------------------- | ---------------------------------- | -------------------------------------------------------- |
| ![Landing page](docs/screenshots/landing.png) | ![Home](docs/screenshots/home.png) | ![Review the scanned items](docs/screenshots/review.png) |

| People                                     | Assign                                       | Summary                                    |
| ------------------------------------------ | -------------------------------------------- | ------------------------------------------ |
| ![Add people](docs/screenshots/people.png) | ![Assign items](docs/screenshots/assign.png) | ![The split](docs/screenshots/summary.png) |

## Why I built this

Splitting a restaurant bill in India is still awkward. Google Pay and Paytm can split a bill, but only by the total, with no item-level scanning: whoever had the ₹600 biryani and whoever had a ₹90 chai pay the same. Splitwise can scan receipts, but only on its paid plan. Most other receipt-splitting apps are built for US bills, with tips and Venmo, and don't understand CGST, SGST, service charge or round-off.

SnapSplit is free, needs no login, understands Indian bills, works in ₹ and pays out over UPI.

## Features

- **Scan a bill** with the camera or from the gallery. OCR reads every item, its quantity and price, plus CGST/SGST, service charge, discounts and round-off.
- **Review and fix** anything OCR got wrong: inline editing, low-confidence items flagged, and a warning when the items don't add up to the printed total (with a one-tap "Use printed total" fix).
- **Tap who had what:** share any item between any number of people, or split everything equally.
- **Exact maths:** tax and service charge are shared in proportion to what each person ordered, discounts reduce shares proportionally, and the person totals always add up to the bill to the paisa. You can also round to whole rupees.
- **Get paid:** a UPI payment link per person (with a QR code on desktop), a WhatsApp summary, copy to clipboard, and a PNG of the split.
- **History:** finished splits are saved on the device, reopen read-only, and delete with undo.
- **Survives a refresh:** the bill in progress is kept in sessionStorage.
- **Landing page** at `/` explaining the app, with a live example split. The app itself lives at `/start`.
- **Add to home screen (PWA):** installable on Android and iOS, opens full-screen, and keeps working offline for everything except scanning.
- **Accessible:** WCAG AA contrast, visible focus rings, 44px tap targets, screen-reader labels, and `prefers-reduced-motion` support.

## Tech stack

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS 3, Zustand, Framer Motion, React Router, Lucide icons, `qrcode`, `html-to-image`, `vite-plugin-pwa`
- **Backend:** Python 3.11, FastAPI, Uvicorn, EasyOCR (PyTorch, CPU only), OpenCV, Pillow + pillow-heif
- **Tests:** Vitest and Testing Library (frontend), pytest (backend)
- **Deploy:** one Docker image serving the API and the built frontend on port 7860 (Hugging Face Spaces)

## Architecture

```mermaid
flowchart LR
    A[Phone camera] --> B[React app]
    B -->|POST /api/scan| C[OpenCV preprocess]
    C --> D[EasyOCR]
    D --> E[Line grouping]
    E --> F[Bill parser]
    F -->|JSON| G[Split engine in the browser]
    G --> H[WhatsApp / UPI]
```

The server only reads the bill. All the splitting happens in the browser, so names, amounts and history never leave the phone.

## How the OCR pipeline works

`POST /api/scan` takes an image (JPG, PNG, WebP or HEIC, up to 10 MB) and returns items, charges and totals in integer paise.

1. **Load and orient.** EXIF rotation is applied (phones store portrait photos sideways), and HEIC from iPhones is decoded.
2. **Resize.** The longest side becomes 1600px, never upscaling more than 2×. That's big enough for small print and small enough to keep OCR fast on a CPU.
3. **Grayscale + CLAHE.** Thermal paper fades and photos are lit unevenly. CLAHE (contrast-limited adaptive histogram equalisation) boosts contrast *locally*, so a faded corner gets lifted without blowing out the rest. The image stays grayscale: EasyOCR reads cleaned grayscale better than a hard black-and-white threshold.
4. **Denoise.** A light non-local-means pass removes sensor noise and paper grain that OCR would read as stray dots and commas.
5. **Deskew.** Text lines are smeared into blobs, `minAreaRect` estimates each one's angle, and a weighted median gives the tilt. The image is rotated straight if it leans between 0.5° and 15°.
6. **EasyOCR** (English, CPU) returns text boxes with confidences. The model is loaded once per process and pre-downloaded into the Docker image.
7. **Line grouping.** Boxes are clustered into printed rows by their vertical centre (within 0.6 × the median text height), then ordered left to right. A bill is a table, so rows matter more than words.
8. **Parsing Indian bills.** A rule-based parser walks the rows top to bottom (header → items → charges → totals):
   - **Keyword rules** recognise CGST, SGST, IGST, GST, VAT, service charge, discounts, round-off, subtotal and grand total, and ignore noise like GSTIN, FSSAI, bill numbers, tables, cashiers and phone numbers. Matching is whole-word, so "Vegetable" isn't a table and "Pan Fried Noodles" isn't a PAN number.
   - **Quantities:** `2 x 180.00 360.00` and `Cold Coffee 2 180 360` both become qty 2 at ₹180. A number only counts as a quantity if quantity × rate = amount, so "Chicken 65" stays a dish name.
   - **Wrapped names** that spill onto a second line are joined back to their item.
   - **Fixing OCR digit mistakes.** Inside tokens that are clearly numbers, O→0, l/I→1, S→5, B→8 and D→0. Split amounts are rejoined (`320 , 00` → 320.00), and a `%` misread as `96` is recovered (`2 . 596` → `2.5%`).
9. **Validation.** Items + charges are checked against the printed grand total. A mismatch of more than ₹1 comes back as a warning, which the Review screen turns into a banner.

## How the split maths works

All money is **integer paise** (₹1 = 100 paise), from the parser to the share text, so floating-point error never creeps in.

1. **Item shares.** Each item's price is split equally between the people who had it using **largest-remainder** distribution. ₹100 between three people is 3334 + 3333 + 3333 paise, never 3333 × 3 with a paisa lost. The odd paisa goes to whoever has the smallest running subtotal, so it doesn't always land on the same person.
2. **Subtotals.** Each person's subtotal is the sum of their item shares.
3. **Proportional charges.** Every tax, service charge, discount and other charge is shared in proportion to subtotals, again by largest remainder, so each charge's shares add up to exactly that charge. Order ₹300 of food and you pay three times the GST of someone who ordered ₹100. Discounts work the same way with negative amounts.
4. **Round-off** isn't a tax, so it isn't spread like one. It's absorbed in the final rounding so the totals land exactly on the bill total.
5. **Rounding modes.** *Exact paise* gives totals that sum to the bill total exactly. *Round to ₹* gives whole-rupee totals, again by largest remainder, that sum to the bill total rounded to the nearest rupee.
6. **Edge cases:** one person, someone who had nothing (₹0, still listed), everyone on a ₹0 subtotal (charges split equally), and ₹0 items.

Largest remainder is what makes the totals **always** add up: every split hands out exactly the integer amount it was given. The test suite checks this with a seeded **500-case property test**, which generates random bills (1–15 items, 2–8 people, random assignments, taxes, service charges, discounts and round-offs) and asserts, in both rounding modes, that the person totals sum to the bill total, every total is a whole number of paise, and every charge's shares sum to that charge.

## Running locally

You need Python 3.11 with [uv](https://docs.astral.sh/uv/), and Node 20 or newer.

```bash
make setup          # backend venv + CPU-only PyTorch + requirements, then npm ci
make dev-backend    # API on http://localhost:8000
make dev-frontend   # UI on http://localhost:5173, proxying /api to the API
```

If 8000 or 5173 are taken, override the ports:

```bash
make dev-backend API_PORT=8077
make dev-frontend API_PORT=8077 WEB_PORT=5180
```

The first scan downloads the EasyOCR model (about 100 MB) into `~/.EasyOCR/`. `make samples` regenerates the three sample bills in `backend/samples/`.

To try the installable app locally, run `cd frontend && npm run build && npx vite preview`. The service worker only runs in production builds. Chrome's DevTools → Application panel shows the manifest and the install status.

## Running tests

```bash
make test
```

- **Backend (pytest):** the parser, line grouping and API, including real OCR on all three sample bills (about 40 s).
- **Frontend (Vitest):** the split engine (including the 500-case property test), ₹ formatting, share text and UPI links, plus a full-flow test that renders the app with a mocked scan and checks the summary totals.

## Deploying to Hugging Face Spaces

1. Create a new Space on [huggingface.co/new-space](https://huggingface.co/new-space). Pick **Docker** as the SDK and the **Blank** template. The free CPU hardware is enough.
2. Add the Space as a git remote and push this repo:
   ```bash
   git remote add space https://huggingface.co/spaces/<your-username>/snapsplit
   git push space main
   ```

   The YAML header at the top of this README tells Spaces to build the `Dockerfile` and serve port 7860.
3. Wait for the build (about 10 minutes the first time: it installs CPU PyTorch and pre-downloads the OCR model). The Space's **Logs** tab shows progress.
4. Open the Space. `/api/health` should return `{"status":"ok","ocr_ready":true}`. Then try the sample bill.

To test the same image locally first: `make docker-build && make docker-run`, then open [http://localhost:7860](http://localhost:7860). Set `DOCKER=podman` to use Podman.

## Challenges & what I learned

### Reading faded thermal receipts

### Making the money maths add up exactly

### Designing for a phone at a dinner table

### What I'd do differently

## Future improvements

- Hindi and regional-language bills
- Handwritten bills
- Learning from the corrections people make on the Review screen
- Splitting several bills from one outing (dinner, then dessert, then the cab)
- Group links, so friends can tap their own items on their own phones

## Design decisions

Key engineering and product trade-offs in the codebase.

1. **Item shares:** leftover paise go to the person with the smallest running subtotal (ties: whoever is listed first). It's deterministic, and the odd paisa doesn't always land on the same person.
2. **Round-off display:**
   - In paise mode, the round-off is spread by largest remainder on subtotals and shown as a "Round off" line.
   - Rupee mode shows a single "Rounding" line.
   - Each person's items + charge lines = their total, exactly.
3. **Round-off sign and zero charges:**
   - The parser flips a round-off's sign when OCR lost the minus and the grand total proves it.
   - It drops ₹0.00 charges. On the cafe bill, CGST and SGST are exactly ₹31.00 each, so Round Off prints 0.00 and isn't in its expected JSON.
4. **Ignore rules:**
   - "pan" only matches as "PAN No/Number/:", so "Pan Fried Noodles" stays an item.
   - "table" is matched as a whole word, so "Vegetable" survives.
5. **Qty rule tightened:** the `q a` quantity rule applies only when q ≤ 50 and q × rate = amount. Otherwise "Chicken 65 180.00" would get qty 65. An unexplained whole number stays in the name.
6. **OCR fixes:**
   - "%" read as "96" (`2 . 596` → `2.5%`)
   - split words rejoined (`Masa la` → `Masala`)
   - Title Case keeps small words lowercase (`Brownie with Ice Cream`)
   - extra digit fixes D→0 and i→1
7. **Restaurant name in unit test fixtures:** for position-less test fixtures, the header region ("top 15%") is measured by line index.
8. **Wrapped names:**
   - A name line joins the item below if it's within 1.5 line heights (line pitch = 1.6 × glyph height).
   - An indented or lower-case line right after an item continues that item's name.
9. **Deskew:** the angle comes from `minAreaRect` on morphologically smeared text-line blobs (a weighted median), not one rectangle over all dark pixels. It's more robust to the photo's edges.
10. **Upload check:** a file is accepted if its content type **or** its extension is allowed, because some phones send `application/octet-stream`. A missing `file` field gets the 400 message.
11. **History reopens** at `/summary?history=<id>`, read-only with no toggles.
12. **"You" in share text:** the WhatsApp text uses "You" for the person marked you. The UI uses "Name (you)". The "Pay X at" line appears only with a valid UPI ID.
13. **Fonts in the PNG:** the Google Fonts link has `crossorigin="anonymous"` so html-to-image can embed the fonts. If embedding fails, the PNG falls back to `skipFonts`.
14. **sessionStorage limit:** sessionStorage holds the downscaled image data URL. If it exceeds the quota, the bill is saved without the image.
15. **Bundled fonts:** `backend/scripts/fonts/` includes the Liberation Mono TTFs used to render the sample bills, along with their licence.
16. **Muted text colour:** `--text-3` is `#8A8A8A` instead of `#6B6B6B`, raising contrast to ~5.8:1 on `--bg` and ~5:1 on `--surface-2` to meet WCAG AA.
17. **Inputs keep the focus ring:** fields show the global 2px yellow outline on focus as well as the accent border, so every interactive element has the same ring.
18. **Secondary palette:** `--coral`, `--teal` and `--sky` complement the main yellow accent. Charge-type tags are 8px pills with a 12% fill: tax teal, service coral, discount green, other sky, round-off muted. On Review the type selector is itself the tag; on Summary the charge label sits in the tag. The `.tag-*` classes live outside `@layer` because their names are built at runtime, which Tailwind's scanner can't see.
19. **Landing page and app home:** `/` is the landing page and `/start` is the bill-scanning home screen. The hero visual uses the real `computeSplit` on the Cafe Mocha bill (Rahul: Cold Coffee; Priya: Club Sandwich and Brownie; Paneer Tikka and Fries shared). `useScanStarter` (exported from `HomeScreen.tsx`) runs the sample flow for both pages, and `PersonReceipt` is exported from `SummaryScreen.tsx` for the hero cards.
20. **PWA:** installable via `vite-plugin-pwa`. The service worker precaches the app shell, never caches `/api`, and caches Google Fonts CacheFirst.
21. **Install prompt store:** `src/lib/install.ts` keeps the `beforeinstallprompt` event, the standalone state and the dismissal. The landing install strip shows only when install is possible (a prompt event, or iOS Safari).
22. **PWA icons:** generated from `favicon.svg` (the receipt slip with the yellow square) via `node scripts/make-icons.mjs`. The maskable icon scales the mark to 75% so its corners stay in the safe zone.
23. **Offline scanning:** when `navigator.onLine` is false, a failed scan says `You're offline. Scanning needs an internet connection.`; otherwise it keeps the "Couldn't reach the server" message.
