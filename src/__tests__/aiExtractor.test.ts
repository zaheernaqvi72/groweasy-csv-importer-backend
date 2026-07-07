import { ParsedCSVRow } from "../types/crm";

// A single shared mock for chat.completions.create across the whole file
const mockCreate = jest.fn();

jest.mock("openai", () => {
  return jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: mockCreate,
      },
    },
  }));
});

// Import AFTER the mock is set up so the module captures the mock
import { extractCRMRecords, extractCRMRecordsStreaming } from "../services/aiExtractor";

function makeResponse(records: object[]) {
  return {
    choices: [{ message: { content: JSON.stringify({ records }) } }],
  };
}

beforeEach(() => {
  process.env.OPENAI_API_KEY = "test-key";
  mockCreate.mockReset();
});

describe("extractCRMRecords", () => {
  it("returns extracted records and skipped entries from AI response", async () => {
    mockCreate.mockResolvedValueOnce(
      makeResponse([
        { name: "John Doe", email: "john@example.com", mobile_without_country_code: "9876543210", crm_status: "GOOD_LEAD_FOLLOW_UP" },
        { name: "Jane Smith", email: "jane@example.com", mobile_without_country_code: "9876543211", crm_status: "BAD_LEAD" },
        { _skip: true, _reason: "No email or mobile" },
      ])
    );

    const rows: ParsedCSVRow[] = [
      { Name: "John Doe", Email: "john@example.com", Phone: "9876543210" },
      { Name: "Jane Smith", Email: "jane@example.com", Phone: "9876543211" },
      { Name: "No Contact", Notes: "nothing" },
    ];

    const result = await extractCRMRecords(rows, ["Name", "Email", "Phone", "Notes"], 20);

    expect(result.success).toHaveLength(2);
    expect(result.skipped).toHaveLength(1);
    expect(result.success[0].name).toBe("John Doe");
    expect(result.success[0].crm_status).toBe("GOOD_LEAD_FOLLOW_UP");
    expect(result.skipped[0].reason).toBe("No email or mobile");
  });

  it("processes records in two batches and accumulates results", async () => {
    mockCreate
      .mockResolvedValueOnce(makeResponse([{ name: "John", email: "john@example.com" }]))
      .mockResolvedValueOnce(makeResponse([{ name: "Jane", email: "jane@example.com" }]));

    const rows: ParsedCSVRow[] = [
      { name: "John", email: "john@example.com" },
      { name: "Jane", email: "jane@example.com" },
    ];

    const result = await extractCRMRecords(rows, ["name", "email"], 1);

    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(result.success).toHaveLength(2);
    expect(result.success[0].name).toBe("John");
    expect(result.success[1].name).toBe("Jane");
  });

  it("fires onProgress callback with correct processed/total counts", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse([{ name: "Test", email: "t@example.com" }]));

    const updates: [number, number][] = [];
    await extractCRMRecords(
      [{ name: "Test", email: "t@example.com" }],
      ["name", "email"],
      20,
      (processed, total) => updates.push([processed, total])
    );

    expect(updates).toEqual([[1, 1]]);
  });

  it("retries on transient failure and succeeds on the third attempt", async () => {
    mockCreate
      .mockRejectedValueOnce(new Error("API timeout"))
      .mockRejectedValueOnce(new Error("API timeout"))
      .mockResolvedValueOnce(makeResponse([{ name: "John", email: "john@example.com" }]));

    const result = await extractCRMRecords(
      [{ name: "John", email: "john@example.com" }],
      ["name", "email"],
      20
    );

    expect(mockCreate).toHaveBeenCalledTimes(3);
    expect(result.success).toHaveLength(1);
  }, 15000);

  it("throws after exhausting all 3 retry attempts", async () => {
    mockCreate.mockRejectedValue(new Error("Persistent failure"));

    await expect(
      extractCRMRecords([{ name: "John", email: "john@example.com" }], ["name", "email"], 20)
    ).rejects.toThrow("Persistent failure");

    expect(mockCreate).toHaveBeenCalledTimes(3);
  }, 15000);
});

describe("extractCRMRecordsStreaming", () => {
  it("calls onBatch once per batch with correct processed/total counts", async () => {
    mockCreate
      .mockResolvedValueOnce(makeResponse([{ name: "A", email: "a@example.com" }]))
      .mockResolvedValueOnce(makeResponse([{ name: "B", email: "b@example.com" }]));

    const batches: { processed: number; total: number }[] = [];

    await extractCRMRecordsStreaming(
      [{ name: "A", email: "a@example.com" }, { name: "B", email: "b@example.com" }],
      ["name", "email"],
      1,
      {
        onBatch: (_records, _skipped, processed, total) => {
          batches.push({ processed, total });
        },
      }
    );

    expect(batches).toHaveLength(2);
    expect(batches[0]).toEqual({ processed: 1, total: 2 });
    expect(batches[1]).toEqual({ processed: 2, total: 2 });
  }, 15000);

  it("calls onError and marks the failed batch rows as skipped", async () => {
    mockCreate.mockRejectedValue(new Error("AI down"));

    const errors: unknown[] = [];
    const allSkipped: unknown[] = [];

    await extractCRMRecordsStreaming(
      [{ name: "X", email: "x@example.com" }],
      ["name", "email"],
      20,
      {
        onBatch: (_records, skipped) => allSkipped.push(...skipped),
        onError: (err) => errors.push(err),
      }
    );

    expect(errors).toHaveLength(1);
    expect(allSkipped).toHaveLength(1);
  }, 15000);

  it("streams records incrementally — each onBatch fires before the next batch starts", async () => {
    const callOrder: string[] = [];

    mockCreate
      .mockImplementationOnce(async () => {
        callOrder.push("ai-batch-1");
        return makeResponse([{ name: "A", email: "a@example.com" }]);
      })
      .mockImplementationOnce(async () => {
        callOrder.push("ai-batch-2");
        return makeResponse([{ name: "B", email: "b@example.com" }]);
      });

    await extractCRMRecordsStreaming(
      [{ name: "A", email: "a@example.com" }, { name: "B", email: "b@example.com" }],
      ["name", "email"],
      1,
      {
        onBatch: (_records, _skipped, processed) => {
          callOrder.push(`onBatch-${processed}`);
        },
      }
    );

    // Each AI call should be immediately followed by its onBatch
    expect(callOrder).toEqual(["ai-batch-1", "onBatch-1", "ai-batch-2", "onBatch-2"]);
  }, 15000);
});
