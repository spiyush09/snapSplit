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

The screenshots below follow the offline sample. Priya, Rahul and Aarav split a ₹1,302 Café Mocha bill.

1. **[Add a receipt](docs/screenshots/home.png).** Take a photo, upload an image, enter items manually or try the sample bill.
2. **[Check the items](docs/screenshots/review.png).** Compare quantities, prices and charges with the original receipt. Correct any missed rows or misread amounts.
3. **[Add people](docs/screenshots/people.png).** Enter a name for everyone at the table, including yourself.
4. **[Assign dishes](docs/screenshots/assign.png).** Tap the names next to each dish. Use **All** for shared dishes or **Split everything equally** for the whole bill. [See the mobile layout](docs/screenshots/mobile.png).
5. **[Share the result](docs/screenshots/summary.png).** Choose exact paise or rounded rupees. Share on WhatsApp, copy the summary or select **Download image**. For UPI payment links, select who paid and enter their UPI ID.

![Priya and Rahul share the coffees, Aarav gets the sandwich, and everyone shares the paneer and fries](docs/screenshots/assign.png)

The [split engine](frontend/src/lib/split.ts) calculates in integer paise and distributes rounding differences. In this example, Priya owes ₹553.01, Rahul owes ₹353.51 and Aarav owes ₹395.48. Their shares add up to ₹1,302.00 including GST.

| Summary in dark mode | Downloaded PNG |
| --- | --- |
| [![Individual receipts and sharing controls](docs/screenshots/dark.png)](docs/screenshots/dark.png) | [![Café Mocha share card with each person's amount and percentage](docs/screenshots/export.png)](docs/screenshots/export.png) |

## Where your data goes

| Version         | Receipt processing                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Standalone HTML | Tesseract.js reads photos in the browser. The sample uses a bundled result.                                                          |
| Web app         | Photos go to the FastAPI server for OpenCV and PaddleOCR processing. Manual entry works offline after the app is installed and cached. |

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

Open [localhost:5173](http://localhost:5173). Vite proxies API requests to port 8000. The default backend runs PaddleOCR PP-OCRv4 on CPU through RapidOCR and ONNX Runtime. Setup installs the detector and downloads the English mobile recognizer into `backend/.models/`. The backend verifies its SHA-256 checksum and runs offline. A missing or corrupt model stops startup. Run `make setup-backend` to restore it.

For an existing EasyOCR checkout, run `make setup-backend` before restarting the server. New installations need no PyTorch. To compare or roll back locally, run `make setup-backend OCR_ENGINE=easy` and `make dev-backend OCR_ENGINE=easy`. This uses a separate `backend/.venv-easy` and the previous EasyOCR reader. Direct Uvicorn launches select the reader with `SNAPSPLIT_OCR_ENGINE=paddle` (default) or `easy` in the matching environment.

Docker bundles one reader and its model weights. Use `make docker-build OCR_ENGINE=easy IMAGE=snapsplit:easy` and `make docker-run IMAGE=snapsplit:easy` for a rollback image. Blur, faint print and complex layouts can cause OCR errors. Check the item rows before splitting, even if the total is correct.

### Tests and builds

```sh
make test
npm --prefix frontend run build
```

The backend tests run real OCR on [sample receipts](backend/samples), including a compressed image. The frontend tests cover receipt parsing, split calculations, sharing, theme selection and the full bill flow with a mocked API.
