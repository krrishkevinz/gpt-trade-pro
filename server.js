
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    name: "GPT Trade Pro",
    status: "Backend running"
  });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "online" });
});

// Signal endpoint — live market data
app.post("/api/signal", async (req, res) => {
  try {
    const { symbol, interval, apikey } = req.body;

    if (!symbol || !interval || !apikey) {
      return res.status(400).json({
        error: "Symbol, interval and API key are required"
      });
    }

    const response = await fetch(
      `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=100&apikey=${encodeURIComponent(apikey)}`
    );

    const data = await response.json();

    if (!response.ok || data.status === "error" || !data.values) {
      return res.status(502).json({
        error: data.message || "Market data unavailable"
      });
    }

    res.json({
      symbol,
      interval,
      status: "data_received",
      values: data.values
    });

  } catch (error) {
    res.status(500).json({
      error: "Server error",
      message: error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`GPT Trade Pro running on port ${PORT}`);
});
