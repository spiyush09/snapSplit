# SnapSplit

Split a restaurant bill by what each person ordered. Scan a receipt, tap the names next to each dish, and share the breakdown on WhatsApp. SnapSplit handles GST, discounts, service charges and round-off in Indian rupees. No account required.

![SnapSplit landing page with a sample café receipt and each person’s share](docs/screenshots/landing.png)

## Try it offline

With Node.js 22 and npm installed, run these commands from the repository root.

```sh
npm --prefix frontend ci
npm --prefix frontend run build:artifact
```

Open the generated `SnapSplit.html` in a browser and choose **Try a sample bill** on the landing page. The file includes the app, an English OCR model and a sample receipt. You can copy it to another device and use it without a server.

## Split a bill

1. **[Add a receipt](docs/screenshots/home.png).** Take a photo, upload an image or type in the items. Keep the receipt flat and all four corners in view.
2. **[Check the items](docs/screenshots/review.png).** Compare the quantities, prices and charges with the receipt. Correct any missed rows or misread amounts.
3. **[Add people](docs/screenshots/people.png).** Select one or more names for each dish. Use **All** for a shared dish or **Split everything equally** for the whole table.
4. **[Share the result](docs/screenshots/summary.png).** Choose who paid and enter their UPI ID to generate payment links. Send the summary on WhatsApp, copy it or download a PNG.

![Priya and Rahul assign dishes and see their running totals](docs/screenshots/assign.png)

For example, two people sharing a ₹320 starter each get ₹160 added to their subtotal. Someone who only ordered a drink pays for the drink and their share of the charges. The [split engine](frontend/src/lib/split.ts) calculates in integer paise and distributes rounding differences so the shares add up to the bill total.

## Where your data goes

| Version | Receipt processing |
| --- | --- |
| Standalone HTML | Tesseract.js reads photos in the browser. The sample uses a bundled result. |
| Web app | Photos go to the FastAPI server for OpenCV and EasyOCR processing. Manual entry works offline after the app is installed and cached. |

Both versions keep the current bill in browser session storage. Saved splits, recent names, the payer’s UPI ID and your light or dark theme preference stay in local browser storage. Clearing site data removes them.

## Run the web app

### Docker

```sh
make docker-build
make docker-run
```

Open [localhost:7860](http://localhost:7860). The image includes the frontend, API and English OCR weights. Check [API health](http://localhost:7860/api/health) for model readiness.

For a Hugging Face Spaces deployment, set `sdk: docker` and `app_port: 7860` in the Space’s README metadata.

### Local development

Install Python 3.11, Node.js 22, [uv](https://docs.astral.sh/uv/) and Make. Run `make setup` once, then start the two services in separate terminals.

```sh
make dev-backend
```

```sh
make dev-frontend
```

Open [localhost:5173](http://localhost:5173). Vite proxies API requests to port 8000. The first backend startup downloads the English OCR weights and may take a few minutes.

### Tests and builds

```sh
make test
npm --prefix frontend run build
```

The backend tests run real OCR on [sample receipts](backend/samples), including a compressed image. The frontend tests cover receipt parsing, split calculations, sharing, theme selection and the full bill flow with a mocked API.
