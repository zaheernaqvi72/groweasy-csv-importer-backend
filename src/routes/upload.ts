import { Router, Request, Response } from "express";
import multer from "multer";
import { parseCSV } from "../services/csvParser";
import { extractCRMRecords, extractCRMRecordsStreaming } from "../services/aiExtractor";
import { createError } from "../middleware/errorHandler";

function getApiKey(): string | undefined {
  const provider = (process.env.AI_PROVIDER || "openai").toLowerCase();
  return provider === "groq" ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY;
}

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.originalname.endsWith(".csv")
    ) {
      cb(null, true);
    } else {
      cb(createError("Only CSV files are allowed", 400));
    }
  },
});

/**
 * POST /api/upload/preview
 * Accepts a CSV file, parses it, and returns a preview without AI processing.
 */
router.post("/preview", upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) {
    throw createError("No file uploaded", 400);
  }

  const { headers, rows, totalRows } = parseCSV(req.file.buffer);

  res.json({
    headers,
    rows,
    totalRows,
    fileName: req.file.originalname,
    fileSize: req.file.size,
  });
});

/**
 * POST /api/upload/import
 * Accepts a CSV file, parses it, runs AI extraction, and returns CRM records.
 */
router.post("/import", upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) {
    throw createError("No file uploaded", 400);
  }

  if (!getApiKey()) {
    throw createError("No AI API key configured on server (OPENAI_API_KEY or GROQ_API_KEY)", 500);
  }

  const { headers, rows } = parseCSV(req.file.buffer);

  if (rows.length === 0) {
    return res.json({
      success: [],
      skipped: [],
      totalImported: 0,
      totalSkipped: 0,
    });
  }

  const batchSize = parseInt(process.env.AI_BATCH_SIZE || "20", 10);
  const { success, skipped } = await extractCRMRecords(rows, headers, batchSize);

  res.json({
    success,
    skipped,
    totalImported: success.length,
    totalSkipped: skipped.length,
  });
});

/**
 * POST /api/upload/import-stream
 * Same as /import but streams results back as Server-Sent Events (SSE).
 * Each AI batch completion emits a "batch" event with extracted records so far.
 * The client receives real progress and can render results incrementally.
 */
router.post("/import-stream", upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  if (!getApiKey()) {
    res.status(500).json({ error: "No AI API key configured on server (OPENAI_API_KEY or GROQ_API_KEY)" });
    return;
  }

  // Set up SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering
  res.flushHeaders();

  const sendEvent = (data: object) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Send a keepalive comment every 20s so proxies/browsers don't
  // close the connection during long AI processing between batches.
  const keepalive = setInterval(() => {
    if (!res.writableEnded) res.write(": keepalive\n\n");
  }, 20_000);

  const { headers, rows } = parseCSV(req.file.buffer);

  if (rows.length === 0) {
    clearInterval(keepalive);
    sendEvent({ type: "done", totalImported: 0, totalSkipped: 0 });
    res.end();
    return;
  }

  const batchSize = parseInt(process.env.AI_BATCH_SIZE || "20", 10);

  try {
    await extractCRMRecordsStreaming(rows, headers, batchSize, {
      onBatch: (batchRecords, batchSkipped, processed, total) => {
        sendEvent({
          type: "batch",
          records: batchRecords,
          skipped: batchSkipped,
          processed,
          total,
        });
      },
      onError: (err, batchIndex) => {
        sendEvent({ type: "batch_error", batchIndex, message: String(err) });
      },
    });

    sendEvent({ type: "done" });
  } catch (err) {
    sendEvent({ type: "error", message: err instanceof Error ? err.message : "Unknown error" });
  } finally {
    clearInterval(keepalive);
    res.end();
  }
});

export default router;
