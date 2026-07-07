# GrowEasy CSV Importer - Backend

Node.js/Express API server that accepts any CSV file, parses it, and uses AI to intelligently extract and map CRM lead information into GrowEasy CRM format — regardless of column names, layouts, or data structures.

## Live URLs

- **Backend API:** https://groweasy-backend-production.up.railway.app
- **Frontend App:** https://groweasy-csv-importer-frontend.vercel.app
- **Frontend Repo:** https://github.com/zaheernaqvi72/groweasy-csv-importer-frontend

---

## Features

- **Any CSV format** - No fixed column assumptions; AI maps whatever headers exist
- **Batched AI extraction** - Processes records in configurable batches (default 20) to handle large files
- **Retry with backoff** - Each batch retries up to 3x on AI failure with exponential backoff
- **SSE streaming** - Real-time progress streamed to the frontend via Server-Sent Events
- **Multi-provider AI** - Supports OpenAI (GPT-4o-mini) and Groq (llama-3.3-70b-versatile)
- **Skip logic** - Records with neither email nor mobile are automatically skipped
- **Multi-value handling** - Extra emails/phones overflow into `crm_note`
- **Strict enum enforcement** - Only valid `crm_status` and `data_source` values are used
- **Unit tested** - 21 tests covering CSV parsing and AI extraction logic
- **Type-safe** - Full TypeScript throughout

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Runtime | Node.js 20+, Express |
| Language | TypeScript |
| AI | OpenAI SDK (OpenAI GPT-4o-mini or Groq llama-3.3-70b-versatile) |
| CSV Parsing | `csv-parse` |
| File Upload | `multer` (memory storage) |
| Streaming | Server-Sent Events (SSE) |
| Testing | Jest + ts-jest |
| Deploy | Railway |

---

## Project Structure

```
src/
├── index.ts                  # Express app entry point
├── routes/
│   └── upload.ts             # POST /api/upload/preview & /api/upload/import-stream
├── services/
│   ├── csvParser.ts          # csv-parse wrapper + chunkArray utility
│   └── aiExtractor.ts        # Batched AI extraction with retry and SSE streaming
├── middleware/
│   └── errorHandler.ts       # Centralized Express error handler
├── types/
│   └── crm.ts                # Shared CRM TypeScript interfaces
└── __tests__/
    ├── csvParser.test.ts      # 10 unit tests for CSV parsing
    └── aiExtractor.test.ts    # 11 unit tests for AI extraction
```

---

## Quick Start

### Prerequisites

- Node.js 20+
- A Groq API key (free) → [console.groq.com](https://console.groq.com) — **or** an OpenAI API key

### 1. Clone and install

```bash
git clone https://github.com/zaheernaqvi72/groweasy-csv-importer-backend.git
cd groweasy-csv-importer-backend
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and set your API key
```

### 3. Run

```bash
npm run dev       # Development (ts-node-dev, hot reload)
npm run build     # Compile TypeScript
npm start         # Production (node dist/index.js)
```

Server starts on **http://localhost:4000**.

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `4000` | Express server port |
| `AI_PROVIDER` | `openai` | `openai` or `groq` |
| `GROQ_API_KEY` | *(required if using Groq)* | Groq API key |
| `OPENAI_API_KEY` | *(required if using OpenAI)* | OpenAI API key |
| `AI_MODEL` | provider default | Override model name |
| `AI_BATCH_SIZE` | `20` | Records per AI batch |
| `FRONTEND_URL` | `http://localhost:3000` | CORS allowed origin |
| `NODE_ENV` | `development` | Environment |

**To use Groq (recommended — free tier available):**
```env
AI_PROVIDER=groq
GROQ_API_KEY=your_groq_key_here
AI_MODEL=llama-3.3-70b-versatile
```

**To use OpenAI:**
```env
AI_PROVIDER=openai
OPENAI_API_KEY=your_openai_key_here
AI_MODEL=gpt-4o-mini
```

---

## API Reference

### `GET /api/health`

Health check endpoint.

**Response:**
```json
{ "status": "ok", "timestamp": "2026-07-07T10:00:00.000Z" }
```

---

### `POST /api/upload/preview`

Parses the CSV and returns headers and sample rows. **No AI call.**

**Request:** `multipart/form-data` with a `file` field (CSV)

**Response:**
```json
{
  "headers": ["Name", "Phone", "Email"],
  "rows": [{ "Name": "John", "Phone": "9876543210", "Email": "john@example.com" }],
  "totalRows": 150,
  "fileName": "leads.csv",
  "fileSize": 12345
}
```

---

### `POST /api/upload/import-stream`

Sends CSV records to AI in batches and streams results back via **Server-Sent Events (SSE)**.

**Request:** `multipart/form-data` with a `file` field (CSV)

**Response:** `text/event-stream` — emits JSON events:

| Event type | Payload |
|------------|---------|
| `batch` | `{ type, records, skipped, processed, total }` |
| `batch_error` | `{ type, batchIndex, message }` |
| `done` | `{ type: "done" }` |
| `error` | `{ type, message }` |

---

## CRM Fields Extracted

| Field | Description |
|-------|-------------|
| `created_at` | Lead creation date |
| `name` | Full name |
| `email` | Primary email |
| `country_code` | Dialing code (e.g. `+91`) |
| `mobile_without_country_code` | Mobile digits only |
| `company` | Company name |
| `city` | City |
| `state` | State/province |
| `country` | Country |
| `lead_owner` | Owner email or name |
| `crm_status` | `GOOD_LEAD_FOLLOW_UP` / `DID_NOT_CONNECT` / `BAD_LEAD` / `SALE_DONE` |
| `crm_note` | Remarks, extra contacts, follow-up notes |
| `data_source` | `leads_on_demand` / `meridian_tower` / `eden_park` / `varah_swamy` / `sarjapur_plots` |
| `possession_time` | Property possession timeline |
| `description` | Additional description |

---

## AI Prompt Engineering

The prompt instructs the AI to:

1. **Map columns intelligently** — `"Cell"`, `"Contact No"`, `"Tel"` → mobile; `"First Name"` + `"Last Name"` → name; etc.
2. **Enforce enum values** — only valid `crm_status` and `data_source` values; leave blank if uncertain
3. **Handle multi-value fields** — first email/phone in the primary field, extras appended to `crm_note`
4. **Skip invalid records** — records with neither email nor mobile are excluded
5. **Preserve date formats** — `created_at` must be parseable by JavaScript `new Date()`
6. **Return structured JSON** — strict schema enforced via system prompt

---

## Running Tests

```bash
npm test                  # Run all 21 tests
npm run test:coverage     # With coverage report
```

---

## Deployment

Deployed on **Railway** via direct upload. To redeploy:

```bash
railway login
railway link               # Link to the groweasy-backend project
railway up --detach        # Upload and deploy
```

Set environment variables in the Railway dashboard or via:
```bash
railway variables set AI_PROVIDER=groq GROQ_API_KEY=your_key FRONTEND_URL=https://your-frontend.vercel.app
```

---

## Author

**Sayed Zaheer Abass**
GitHub: [github.com/zaheernaqvi72](https://github.com/zaheernaqvi72)

---

## Position Applied For

Software Developer Intern — GrowEasy
