
// =====================================
// MTBRIDGE API CONNECTION
// =====================================

const MTBRIDGE_API = "https://webhook.mtbridge.in";

let mt5BotEnabled = false;

async function mtBridgeRequest(endpoint, payload = {}) {
  const apiKey = process.env.MTBRIDGE_API_KEY;

  if (!apiKey) {
    throw new Error("MTBRIDGE_API_KEY is missing from Render Environment");
  }

  const response = await fetch(`${MTBRIDGE_API}/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      ...payload,
      apikey: apiKey
    })
  });

  const data = await response.json();

  if (!response.ok || data.success === false) {
    throw new Error(data.message || data.error || "MTBridge request failed");
  }

  return data;
}

// Check MT5 connection and account balance
app.get("/api/mt5/balance", async (req, res) => {
  try {
    const data = await mtBridgeRequest("balance");

    res.json({
      connected: true,
      account: data
    });
  } catch (error) {
    res.status(502).json({
      connected: false,
      error: error.message
    });
  }
});

// Check open MT5 positions
app.get("/api/mt5/positions", async (req, res) => {
  try {
    const data = await mtBridgeRequest("positions");

    res.json({
      connected: true,
      positions: data
    });
  } catch (error) {
    res.status(502).json({
      connected: false,
      error: error.message
    });
  }
});

// Check broker symbol information
app.post("/api/mt5/symbol-info", async (req, res) => {
  try {
    const symbol = String(req.body.symbol || "").trim();

    if (!symbol) {
      return res.status(400).json({
        error: "MT5 symbol is required"
      });
    }

    const data = await mtBridgeRequest("get_symbol_info", {
      symbol
    });

    res.json(data);
  } catch (error) {
    res.status(502).json({
      error: error.message
    });
  }
});

// Start app-side bot control after checking MT5 connection.
// This does NOT place trades yet.
app.post("/api/mt5/start", async (req, res) => {
  try {
    const data = await mtBridgeRequest("balance");

    mt5BotEnabled = true;

    res.json({
      success: true,
      enabled: true,
      message: "MT5 API connection verified. Trading execution is not enabled yet.",
      account: data
    });
  } catch (error) {
    mt5BotEnabled = false;

    res.status(502).json({
      success: false,
      enabled: false,
      error: error.message
    });
  }
});

// Stop app-side bot control
app.post("/api/mt5/stop", (req, res) => {
  mt5BotEnabled = false;

  res.json({
    success: true,
    enabled: false,
    message: "Bot control stopped."
  });
});

// Bot status
app.get("/api/mt5/status", (req, res) => {
  res.json({
    enabled: mt5BotEnabled,
    tradingExecution: false
  });
});
