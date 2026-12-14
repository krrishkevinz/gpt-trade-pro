
import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.TWELVE_DATA_API_KEY;

function ema(values, period) {
  const k = 2 / (period + 1);
  let result = values[0];

  for (let i = 1; i < values.length; i++) {
    result = values[i] * k + result * (1 - k);
  }

  return result;
}

function rsi(values, period = 14) {
  let gains = 0;
  let losses = 0;

  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }

  if (losses === 0) return 100;

  const rs = (gains / period) / (losses / period);
  return 100 - 100 / (1 + rs);
}

app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "GPT Trade Pro",
    version: "1.1.0",
    trading: "signals only",
    automaticTrading: false
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/signal", async (req, res) => {
  try {
    const {
      symbol,
      timeframe = "1h",
      style = "scalping",
      apiKey
    } = req.body || {};

    const key = API_KEY || apiKey;

    if (!key) {
      return res.status(400).json({
        error: "Add your Twelve Data API key in Settings or Render."
      });
    }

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

    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("interval", timeframe);
    url.searchParams.set("outputsize", "100");
    url.searchParams.set("apikey", key);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || data.status === "error" || !data.values) {
      return res.status(502).json({
        error: data.message || "Could not retrieve market candles."
      });
    }

    const candles = data.values.slice().reverse();
    const closes = candles.map(c => Number(c.close));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));

    if (closes.length < 55 || closes.some(v => !Number.isFinite(v))) {
      return res.status(502).json({
        error: "Not enough valid candle data for analysis."
      });
    }

    const last = closes[closes.length - 1];
    const fastEMA = ema(closes.slice(-60), 20);
    const slowEMA = ema(closes.slice(-60), 50);
    const momentum = rsi(closes);

    const direction = fastEMA >= slowEMA ? "BUY" : "SELL";

    const recentRanges = candles.slice(-14).map(c =>
      Number(c.high) - Number(c.low)
    ).filter(v => Number.isFinite(v) && v > 0);

    const averageRange = recentRanges.reduce((a, b) => a + b, 0) /
      Math.max(recentRanges.length, 1);

    const multiplier = style === "swing" ? 1.8 : 1.2;
    const riskDistance = Math.max(averageRange * multiplier, last * 0.0001);

    const stopLoss = direction === "BUY"
      ? last - riskDistance
      : last + riskDistance;

    const takeProfit = direction === "BUY"
      ? last + riskDistance * 2
      : last - riskDistance * 2;

    const trendStrength = Math.min(
      30,
      Math.abs(fastEMA - slowEMA) / last * 10000
    );

    const confidence = Math.round(
      Math.max(50, Math.min(90, 55 + trendStrength +
      (direction === "BUY"
        ? Math.max(0, Math.min(5, (momentum - 50) / 5))
        : Math.max(0, Math.min(5, (50 - momentum) / 5))))
    );

    const price = n => Number(n.toFixed(5));

    const forecastConfidence = Math.max(50, confidence - 8);

    return res.json({
      symbol,
      timeframe,
      style,
      signal: direction,
      entry: price(last),
      stopLoss: price(stopLoss),
      takeProfit: price(takeProfit),
      confidence,
      readings: [
        { name: "Trend", value: direction },
        { name: "EMA 20/50", value: `${price(fastEMA)} / ${price(slowEMA)}` },
        { name: "Momentum", value: momentum >= 50 ? "Bullish" : "Bearish" },
        { name: "RSI 14", value: price(momentum) },
        { name: "Latest close", value: price(last) },
        { name: "Average candle range", value: price(averageRange) },
        { name: "Latest candle", value: candles[candles.length - 1].datetime },
        { name: "Signal decision", value: direction }
      ],
      forecasts: [{
        timeframe,
        nextTwo: [
          { direction, confidence: forecastConfidence },
          { direction, confidence: Math.max(50, forecastConfidence - 5) }
        ]
      }],
      disclaimer: "Technical estimates only. Future candle direction is not guaranteed."
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Signal analysis failed. Please try again."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`GPT Trade Pro running on port ${PORT}`);
});
