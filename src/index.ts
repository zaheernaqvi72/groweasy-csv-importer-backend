import "express-async-errors";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import uploadRouter from "./routes/upload";
import { errorHandler } from "./middleware/errorHandler";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
  })
);

app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api/upload", uploadRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  const provider = (process.env.AI_PROVIDER || "openai").toUpperCase();
  const model = process.env.AI_MODEL || (provider === "GROQ" ? "llama-3.3-70b-versatile" : "gpt-4o-mini");
  console.log(`   GrowEasy CSV Importer Backend running on port ${PORT}`);
  console.log(`   AI provider: ${provider}  |  Model: ${model}`);
  console.log(`   Batch size: ${process.env.AI_BATCH_SIZE || 20}`);
});

export default app;
