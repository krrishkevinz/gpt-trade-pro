
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "100kb" }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.TWELVE_DATA_API_KEY;

const ALLOWED_TIMEFRAMES = [
  "1min", "5min", "15min", "30min",
  "1h", "4h", "1day"
];

function ema(values, period) {
  if (values.length < period) {
    throw new Error("Not enough candles for EMA.");
  }

  const multiplier = 2 / (period + 1);
  let result = values[0];

  for (let i = 1; i < values.length; i++) {
    result = values[i] * multiplier +
      result * (1 - multiplier);
  }

  return result;
}

function rsi(values, period = 14) {
  if (values.length <= period) {
    throw new Error("Not enough candles for RSI.");
  }

  let gains = 0;
  let losses = 0;

  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    if (change > 0) {
      gains += change;
    } else {
      losses -= change;
    }
  }

  if (losses === 0 && gains === 0) return 50;
  if (losses === 0) return 100;
  if (gains === 0) return 0;

  const averageGain = gains / period;
  const averageLoss = losses / period;
  const relativeStrength = averageGain / averageLoss;

  return 100 - (100 / (1 + relativeStrength));
}

function formatPrice(value) {
  return Number(value.toFixed(6));
}

app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "GPT Trade Pro",
    version: "1.2.0",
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
        error: "Twelve Data API key is missing."
      });
    }

    if (!symbol || typeof symbol !== "string") {
      return res.status(400).json({
        error: "A valid market symbol is required."
      });
    }

    if (!ALLOWED_TIMEFRAMES.includes(timeframe)) {
      return res.status(400).json({
        error: "Unsupported timeframe."
      });
    }

    if (!["scalping", "swing"].includes(style)) {
      return res.status(400).json({
        error: "Choose scalping or swing trading."
      });
    }

    const url = new URL(
      "https://api.twelvedata.com/time_series"
    );

    url.searchParams.set("symbol", symbol);
    url.searchParams.set("interval", timeframe);
    url.searchParams.set("outputsize", "100");
    url.searchParams.set("apikey", key);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || data.status === "error" || !data.values) {
      return res.status(502).json({
        error: data.message || "Twelve Data market request failed."
      });
    }

    const candles = data.values.slice().reverse();

    const closes = candles.map(c => Number(c.close));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));

    const valid = [...closes, ...highs, ...lows]
      .every(Number.isFinite);

    if (closes.length < 55 || !valid) {
      return res.status(502).json({
        error: "Insufficient or invalid candle data."
      });
    }

    const last = closes[closes.length - 1];

    const fastEMA = ema(closes, 20);
    const slowEMA = ema(closes, 50);
    const momentum = rsi(closes, 14);

    const direction =
      fastEMA > slowEMA ? "BUY" : "SELL";

    const recentRanges = candles
      .slice(-14)
      .map(c => Number(c.high) - Number(c.low))
      .filter(value => Number.isFinite(value) && value > 0);

    if (recentRanges.length === 0) {
      return res.status(502).json({
        error: "Unable to calculate candle volatility."
      });
    }

    const averageRange =
      recentRanges.reduce((a, b) => a + b, 0) /
      recentRanges.length;

    const multiplier = style === "swing" ? 1.8 : 1.2;

    const riskDistance = Math.max(
      averageRange * multiplier,
      last * 0.0001
    );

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

    const momentumScore = direction === "BUY"
      ? Math.max(0, Math.min(5, (momentum - 50) / 5))
      : Math.max(0, Math.min(5, (50 - momentum) / 5));

    const confidence = Math.round(
      Math.max(
        50,
        Math.min(90, 55 + trendStrength + momentumScore)
      )
    );

    const forecastConfidence = Math.max(
      50,
      confidence - 8
    );

    const latestCandle = candles[candles.length - 1];

    const readings = [
      { name: "Trend", value: direction },
      {
        name: "EMA 20/50",
        value: `${formatPrice(fastEMA)} / ${formatPrice(slowEMA)}`
      },
      {
        name: "Momentum",
        value: momentum >= 50 ? "Bullish" : "Bearish"
      },
      { name: "RSI 14", value: formatPrice(momentum) },
      { name: "Latest close", value: formatPrice(last) },
      {
        name: "Average candle range",
        value: formatPrice(averageRange)
      },
      {
        name: "Latest candle",
        value: latestCandle.datetime || "Available"
      },
      { name: "Signal decision", value: direction }
    ];

    return res.json({
      symbol,
      timeframe,
      style,
      signal: direction,
      entry: formatPrice(last),
      stopLoss: formatPrice(stopLoss),
      takeProfit: formatPrice(takeProfit),
      confidence,
      readings,
      forecasts: [
        {
          timeframe,
          nextTwo: [
            {
              direction,
              confidence: forecastConfidence
            },
            {
              direction,
              confidence: Math.max(50, forecastConfidence - 5)
            }
          ]
        }
      ],
      disclaimer:
        "Technical estimates only. Future candle direction is not guaranteed."
    });

  } catch (error) {
    console.error("Signal error:", error);

    return res.status(500).json({
      error: "Signal analysis failed. Please try again."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`GPT Trade Pro running on port ${PORT}`);
});
