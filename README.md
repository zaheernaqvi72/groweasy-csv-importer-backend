# GrowEasy AI-Powered CSV Importer

An intelligent CSV importer that uses AI to extract and map CRM lead information from any CSV format into GrowEasy CRM fields - regardless of column names, layouts, or structures.

## Live Demo

- **Frontend:** [https://groweasy-csv-importer.vercel.app](https://groweasy-csv-importer.vercel.app) _(replace with your hosted URL)_
- **Backend:** [https://groweasy-csv-backend.railway.app](https://groweasy-csv-backend.railway.app) _(replace with your hosted URL)_

---

## Features

- **Drag & Drop Upload** - Drop or browse any CSV file (up to 10MB)
- **CSV Preview** - Virtualized table with sticky headers, horizontal & vertical scrolling - zero AI calls at this stage
- **AI-Powered Extraction** - OpenAI GPT maps arbitrary column names to GrowEasy CRM fields in batches
- **Retry Mechanism** - Each AI batch retries up to 3× on failure with exponential backoff
- **Progress Indicators** - Live progress bar during AI processing
- **Results Dashboard** - Stat cards (imported / skipped / success rate) + expandable skipped records
- **Export CSV** - Download the extracted CRM records as a CSV file
- **Dark Mode** - System preference detected, manually toggleable
- **Virtualized Tables** - `@tanstack/react-virtual` for smooth rendering of large datasets
- **Type Safety** - Full TypeScript on both frontend and backend
- **Docker Support** - Ready-to-run `docker-compose.yml`

---

## Tech Stack

| Layer     | Technology                                    |
|-----------|-----------------------------------------------|
| Frontend  | Next.js 16 (App Router), TypeScript, Tailwind CSS |
| Backend   | Node.js, Express, TypeScript                  |
| AI        | OpenAI GPT-4o-mini (configurable)            |
| CSV Parse | `csv-parse`                                   |
| Upload    | `multer` (memory storage)                     |
| UI Extras | `react-dropzone`, `@tanstack/react-virtual`, `lucide-react` |
| Deploy    | Docker, Vercel (frontend), Railway (backend)  |

---

## Project Structure

```
.
├── backend/
│   ├── src/
│   │   ├── index.ts              # Express app entry
│   │   ├── routes/
│   │   │   └── upload.ts         # /api/upload/preview & /api/upload/import
│   │   ├── services/
│   │   │   ├── csvParser.ts      # csv-parse wrapper
│   │   │   └── aiExtractor.ts    # OpenAI batch extraction with retry
│   │   ├── middleware/
│   │   │   └── errorHandler.ts   # Centralized error handling
│   │   └── types/
│   │       └── crm.ts            # Shared CRM TypeScript types
│   ├── Dockerfile
│   ├── tsconfig.json
│   └── package.json
│
├── frontend/
│   ├── app/
│   │   ├── layout.tsx            # Root layout with ThemeProvider
│   │   ├── page.tsx              # Main 4-step import flow
│   │   └── globals.css
│   ├── components/
│   │   ├── Header.tsx            # Nav with dark mode toggle
│   │   ├── StepIndicator.tsx     # Step 1→4 progress indicator
│   │   ├── DropZone.tsx          # Drag & Drop / file picker
│   │   ├── PreviewTable.tsx      # Virtualized CSV preview
│   │   ├── CRMResultsTable.tsx   # Virtualized CRM results + skipped
│   │   ├── ProgressBar.tsx       # Animated progress bar
│   │   ├── StatCard.tsx          # Summary stat cards
│   │   └── ThemeProvider.tsx     # Dark/light mode context
│   ├── lib/
│   │   ├── api.ts                # Typed API client (preview + import)
│   │   └── utils.ts              # cn(), formatFileSize(), formatNumber()
│   ├── types/
│   │   └── crm.ts                # CRM field types & constants
│   ├── Dockerfile
│   └── package.json
│
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Quick Start - Local Development

### Prerequisites

- Node.js 20+
- An OpenAI API key → [platform.openai.com](https://platform.openai.com)

### 1. Clone the repository

```bash
git clone https://github.com/your-username/groweasy-csv-importer.git
cd groweasy-csv-importer
```

### 2. Set up the Backend

```bash
cd backend
cp .env.example .env
# Edit .env and set your OPENAI_API_KEY
npm install
npm run dev
```

The backend starts on **http://localhost:4000**.

### 3. Set up the Frontend

```bash
cd ../frontend
cp .env.example .env.local
# .env.local already points to http://localhost:4000
npm install
npm run dev
```

The frontend starts on **http://localhost:3000**.

---

## Docker (Full Stack)

```bash
# At the project root
cp .env.example .env
# Edit .env - set OPENAI_API_KEY

docker-compose up --build
```

- Frontend → http://localhost:3000
- Backend → http://localhost:4000

---

## Environment Variables

### Backend (`backend/.env`)

| Variable          | Default         | Description                         |
|-------------------|-----------------|-------------------------------------|
| `PORT`            | `4000`          | Express server port                 |
| `OPENAI_API_KEY`  | *(required)*    | Your OpenAI API key                 |
| `OPENAI_MODEL`    | `gpt-4o-mini`   | OpenAI model to use                 |
| `AI_BATCH_SIZE`   | `20`            | Records per AI batch                |
| `FRONTEND_URL`    | `http://localhost:3000` | CORS allowed origin          |
| `NODE_ENV`        | `development`   | Environment                         |

### Frontend (`frontend/.env.local`)

| Variable               | Default                  | Description          |
|------------------------|--------------------------|----------------------|
| `NEXT_PUBLIC_API_URL`  | `http://localhost:4000`  | Backend API base URL |

---

## API Reference

### `POST /api/upload/preview`

Parses the CSV and returns headers + rows. **No AI call.**

**Request:** `multipart/form-data` with `file` field (CSV)

**Response:**
```json
{
  "headers": ["Name", "Phone", "Email", "..."],
  "rows": [{ "Name": "John", "Phone": "9876543210", ... }],
  "totalRows": 150,
  "fileName": "leads.csv",
  "fileSize": 12345
}
```

---

### `POST /api/upload/import`

Parses the CSV, sends to OpenAI in batches, returns extracted CRM records.

**Request:** `multipart/form-data` with `file` field (CSV)

**Response:**
```json
{
  "success": [
    {
      "name": "John Doe",
      "email": "john@example.com",
      "mobile_without_country_code": "9876543210",
      "country_code": "+91",
      "crm_status": "GOOD_LEAD_FOLLOW_UP",
      ...
    }
  ],
  "skipped": [
    {
      "row": { "Notes": "no contact info" },
      "reason": "No email or mobile"
    }
  ],
  "totalImported": 148,
  "totalSkipped": 2
}
```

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
| `lead_owner` | Owner email/name |
| `crm_status` | `GOOD_LEAD_FOLLOW_UP` / `DID_NOT_CONNECT` / `BAD_LEAD` / `SALE_DONE` |
| `crm_note` | Remarks, extra contacts, follow-ups |
| `data_source` | One of the 5 allowed sources (or blank) |
| `possession_time` | Property possession timeline |
| `description` | Additional description |

---

## AI Prompt Engineering Highlights

- **Intelligent column mapping:** Handles `"Phone"`, `"Cell"`, `"Contact No"`, `"Tel"` → mobile; `"First Name"` + `"Last Name"` → name; etc.
- **Skip logic:** Records without email **and** mobile are skipped automatically
- **Multi-value handling:** Extra emails/phones go into `crm_note`
- **Strict enum enforcement:** Only allowed `crm_status` and `data_source` values are used
- **Batch processing:** Records processed in configurable batches (default 20) to handle large files
- **Retry with backoff:** Each batch retries up to 3× on OpenAI failure

---

## Deployment

### Frontend → Vercel

```bash
cd frontend
vercel --prod
# Set NEXT_PUBLIC_API_URL to your backend URL in Vercel dashboard
```

### Backend → Railway / Render

```bash
# Push to GitHub, connect Railway/Render to your repo
# Set environment variables in dashboard:
# OPENAI_API_KEY, OPENAI_MODEL, FRONTEND_URL, NODE_ENV=production
```

---

## Position Applied For

**Software Developer Intern**

---

## Author

Sayed Zaheer Abbas  
Email: [your-email@example.com]  
GitHub: [github.com/your-username]