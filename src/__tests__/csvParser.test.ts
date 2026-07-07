import { parseCSV, chunkArray } from "../services/csvParser";

describe("parseCSV", () => {
  it("parses a simple CSV buffer correctly", () => {
    const csv = `name,email,phone\nJohn Doe,john@example.com,9876543210\nJane Smith,jane@example.com,9876543211`;
    const result = parseCSV(Buffer.from(csv));

    expect(result.totalRows).toBe(2);
    expect(result.headers).toEqual(["name", "email", "phone"]);
    expect(result.rows[0]).toEqual({
      name: "John Doe",
      email: "john@example.com",
      phone: "9876543210",
    });
  });

  it("handles CSV with BOM prefix", () => {
    const csv = `\uFEFFname,email\nAlice,alice@example.com`;
    const result = parseCSV(Buffer.from(csv));
    expect(result.headers[0]).toBe("name"); // BOM stripped
    expect(result.totalRows).toBe(1);
  });

  it("handles CSV with extra whitespace in cells", () => {
    const csv = `name , email \n  John  ,  john@example.com  `;
    const result = parseCSV(Buffer.from(csv));
    expect(result.rows[0]["name"]).toBe("John");
    expect(result.rows[0]["email"]).toBe("john@example.com");
  });

  it("handles quoted values with commas inside", () => {
    const csv = `name,notes\nJohn,"Interested, will call back"`;
    const result = parseCSV(Buffer.from(csv));
    expect(result.rows[0]["notes"]).toBe("Interested, will call back");
  });

  it("skips empty lines", () => {
    const csv = `name,email\nJohn,john@example.com\n\n\nJane,jane@example.com`;
    const result = parseCSV(Buffer.from(csv));
    expect(result.totalRows).toBe(2);
  });

  it("returns empty rows and headers for empty CSV", () => {
    const csv = `name,email\n`;
    const result = parseCSV(Buffer.from(csv));
    expect(result.totalRows).toBe(0);
    expect(result.headers).toEqual([]);
  });

  it("handles various column name formats", () => {
    const csv = `First Name,Last Name,Mobile No.,E-Mail Address\nJohn,Doe,9876543210,john@example.com`;
    const result = parseCSV(Buffer.from(csv));
    expect(result.headers).toEqual(["First Name", "Last Name", "Mobile No.", "E-Mail Address"]);
    expect(result.rows[0]["First Name"]).toBe("John");
  });

  it("handles mismatched column counts gracefully", () => {
    const csv = `name,email,phone\nJohn,john@example.com`; // missing phone
    const result = parseCSV(Buffer.from(csv));
    expect(result.totalRows).toBe(1);
    expect(result.rows[0]["name"]).toBe("John");
  });
});

describe("chunkArray", () => {
  it("splits an array into equal chunks", () => {
    const arr = [1, 2, 3, 4, 5, 6];
    expect(chunkArray(arr, 2)).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it("handles a remainder chunk correctly", () => {
    const arr = [1, 2, 3, 4, 5];
    expect(chunkArray(arr, 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns single chunk when size >= array length", () => {
    const arr = [1, 2, 3];
    expect(chunkArray(arr, 10)).toEqual([[1, 2, 3]]);
  });

  it("returns empty array for empty input", () => {
    expect(chunkArray([], 5)).toEqual([]);
  });

  it("handles chunk size of 1", () => {
    expect(chunkArray([1, 2, 3], 1)).toEqual([[1], [2], [3]]);
  });
});
