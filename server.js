
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "100kb" }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.TWELVE_DATA_API_KEY;

app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "GPT Trade Pro",
    version: "1.0.0",
    trading: "signals only",
    automaticTrading: false
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/market", async (req, res) => {
  try {
    if (!API_KEY) {
      return res.status(500).json({
        error: "TWELVE_DATA_API_KEY is missing in Render environment variables."
      });
    }

    const { symbol, timeframe = "1h" } = req.body || {};

    if (!symbol || typeof symbol !== "string") {
      return res.status(400).json({
        error: "A market symbol is required."
      });
    }

    const allowed = [
      "1min", "5min", "15min", "30min",
      "1h", "4h", "1day"
    ];

    if (!allowed.includes(timeframe)) {
      return res.status(400).json({
        error: "Unsupported timeframe."
      });
    }

    const pair = symbol.replace("/", "");

    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol", pair);
    url.searchParams.set("interval", timeframe);
    url.searchParams.set("outputsize", "100");
    url.searchParams.set("apikey", API_KEY);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || data.status === "error") {
      return res.status(502).json({
        error: data.message || "Twelve Data request failed."
      });
    }

    return res.json({
      symbol,
      timeframe,
      values: data.values || []
    });

  } catch (error) {
    return res.status(500).json({
      error: error.message || "Server error."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`GPT Trade Pro server running on port ${PORT}`);
});
