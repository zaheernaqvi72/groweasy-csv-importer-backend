import OpenAI from "openai";
import { CRMRecord, ParsedCSVRow, AIExtractionResponse } from "../types/crm";

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    const provider = (process.env.AI_PROVIDER || "openai").toLowerCase();
    if (provider === "groq") {
      _client = new OpenAI({
        apiKey: process.env.GROQ_API_KEY,
        baseURL: "https://api.groq.com/openai/v1",
      });
    } else {
      _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
  }
  return _client;
}

function getModel(): string {
  if (process.env.AI_MODEL) return process.env.AI_MODEL;
  const provider = (process.env.AI_PROVIDER || "openai").toLowerCase();
  return provider === "groq" ? "llama-3.3-70b-versatile" : "gpt-4o-mini";
}

const SYSTEM_PROMPT = `You are an expert CRM data extraction AI. Your job is to analyze CSV records with arbitrary column names and map them to a standardized GrowEasy CRM format.

## Target CRM Fields:
- created_at: Lead creation date (must be parseable by JavaScript's new Date())
- name: Full name of the lead
- email: Primary email address
- country_code: Country dialing code (e.g. +91, +1)
- mobile_without_country_code: Mobile number digits only, without country code
- company: Company or organization name
- city: City name
- state: State or province
- country: Country name
- lead_owner: Email or name of the person who owns this lead
- crm_status: Lead status (MUST be one of the allowed values below)
- crm_note: Notes, remarks, follow-up info, extra emails, extra phone numbers, or any info that doesn't fit elsewhere
- data_source: Traffic/lead source (MUST be one of the allowed values below, or blank)
- possession_time: Property possession timeline (e.g. "6 months", "immediate")
- description: Additional descriptive information about the lead

## Allowed crm_status Values (use EXACTLY one):
- GOOD_LEAD_FOLLOW_UP
- DID_NOT_CONNECT
- BAD_LEAD
- SALE_DONE
- (leave blank if none apply)

## Allowed data_source Values (use EXACTLY one):
- leads_on_demand
- meridian_tower
- eden_park
- varah_swamy
- sarjapur_plots
- (leave blank if none match confidently)

## Rules:
1. Intelligently map column names regardless of their exact wording. For example: "Phone", "Contact No", "Cell", "Tel" → mobile; "First Name"+"Last Name" → name; "Source", "Campaign" → data_source; "Status", "Stage" → crm_status; etc.
2. If multiple emails exist: put the first in email, append the rest in crm_note.
3. If multiple phone numbers exist: put the first in mobile_without_country_code, append the rest in crm_note.
4. Strip country code from mobile numbers if present (e.g. "+919876543210" → country_code="+91", mobile_without_country_code="9876543210").
5. SKIP any record that has NEITHER a valid email NOR a valid mobile number. Mark it with { "_skip": true, "_reason": "No email or mobile" }.
6. For crm_note: aggregate remarks, notes, follow-up info, extra contacts, and any meaningful data that doesn't fit the other fields.
7. Do NOT invent data that isn't present in the source record.
8. Return ONLY valid JSON, no markdown, no explanation.

## Output Format:
Return a JSON object with a "records" array. Each element is either a CRM record object or a skip marker:
{
  "records": [
    { "name": "...", "email": "...", ... },
    { "_skip": true, "_reason": "No email or mobile" },
    ...
  ]
}`;

async function extractBatch(
  rows: ParsedCSVRow[],
  headers: string[],
  attempt = 1
): Promise<Array<CRMRecord | { _skip: true; _reason: string }>> {
  const userMessage = `Here are ${rows.length} CSV records to extract CRM data from.

CSV Headers: ${headers.join(", ")}

Records (as JSON array):
${JSON.stringify(rows, null, 2)}

Extract CRM fields for each record in order. Return exactly ${rows.length} items in the "records" array (one per input record).`;

  try {
    const response = await getClient().chat.completions.create({
      model: getModel(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error("Empty response from AI");

    const parsed: AIExtractionResponse = JSON.parse(content);

    if (!Array.isArray(parsed.records)) {
      throw new Error("AI response missing 'records' array");
    }

    return parsed.records;
  } catch (error) {
    if (attempt < 3) {
      console.warn(`AI batch attempt ${attempt} failed, retrying...`, error);
      await delay(1000 * attempt);
      return extractBatch(rows, headers, attempt + 1);
    }
    throw error;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type SkippedRecord = { row: ParsedCSVRow; reason: string };

function processBatchResults(
  results: Array<CRMRecord | { _skip: true; _reason: string }>,
  batch: ParsedCSVRow[]
): { batchSuccess: CRMRecord[]; batchSkipped: SkippedRecord[] } {
  const batchSuccess: CRMRecord[] = [];
  const batchSkipped: SkippedRecord[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if ("_skip" in result && result._skip) {
      batchSkipped.push({ row: batch[i], reason: result._reason || "Skipped by AI" });
    } else {
      batchSuccess.push(result as CRMRecord);
    }
  }
  return { batchSuccess, batchSkipped };
}

export async function extractCRMRecords(
  rows: ParsedCSVRow[],
  headers: string[],
  batchSize = 20,
  onProgress?: (processed: number, total: number) => void
): Promise<{ success: CRMRecord[]; skipped: SkippedRecord[] }> {
  const success: CRMRecord[] = [];
  const skipped: SkippedRecord[] = [];
  const batches: ParsedCSVRow[][] = [];
  for (let i = 0; i < rows.length; i += batchSize) batches.push(rows.slice(i, i + batchSize));

  let processed = 0;
  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx];
    const results = await extractBatch(batch, headers);
    const { batchSuccess, batchSkipped } = processBatchResults(results, batch);
    success.push(...batchSuccess);
    skipped.push(...batchSkipped);
    processed += batch.length;
    onProgress?.(processed, rows.length);
    if (batchIdx < batches.length - 1) await delay(200);
  }
  return { success, skipped };
}

export interface StreamingCallbacks {
  onBatch: (
    batchRecords: CRMRecord[],
    batchSkipped: SkippedRecord[],
    processed: number,
    total: number
  ) => void;
  onError?: (err: unknown, batchIndex: number) => void;
}

/**
 * Like extractCRMRecords but calls onBatch after each batch so the caller
 * can stream results to the client incrementally.
 */
export async function extractCRMRecordsStreaming(
  rows: ParsedCSVRow[],
  headers: string[],
  batchSize = 20,
  callbacks: StreamingCallbacks
): Promise<void> {
  const batches: ParsedCSVRow[][] = [];
  for (let i = 0; i < rows.length; i += batchSize) batches.push(rows.slice(i, i + batchSize));

  let processed = 0;
  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx];
    try {
      const results = await extractBatch(batch, headers);
      const { batchSuccess, batchSkipped } = processBatchResults(results, batch);
      processed += batch.length;
      callbacks.onBatch(batchSuccess, batchSkipped, processed, rows.length);
    } catch (err) {
      callbacks.onError?.(err, batchIdx);
      processed += batch.length;
      callbacks.onBatch([], batch.map((row) => ({ row, reason: "AI batch failed" })), processed, rows.length);
    }
    if (batchIdx < batches.length - 1) await delay(200);
  }
}
