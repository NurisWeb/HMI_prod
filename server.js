import http from "http";
import { randomUUID } from "crypto";
import url from "url";
import EventSource from "eventsource";

const PORT = 5000;
const ESP32_URL = "http://192.168.4.1";

// simple in-memory session store
const sessions = new Map(); // sid -> lastSeenMs
const SESSION_TTL_MS = 10000;

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function notFound(res) {
  json(res, 404, { error: "not found" });
}

function sseHeaders(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "Access-Control-Allow-Origin": "*"
  });
}

function sseSend(res, eventName, dataObj) {
  const data = typeof dataObj === "string" ? dataObj : JSON.stringify(dataObj);
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${data}\n\n`);
}

function cleanupSessions() {
  const now = Date.now();
  for (const [sid, last] of sessions.entries()) {
    if (now - last > SESSION_TTL_MS) sessions.delete(sid);
  }
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const path = parsed.pathname;

  // CORS preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // health
  if (req.method === "GET" && path === "/api/health") {
    return json(res, 200, { ok: true });
  }

  // handshake
  if (req.method === "GET" && path === "/api/handshake") {
    cleanupSessions();
    const sid = randomUUID().slice(0, 8).replace(/-/g, "");
    sessions.set(sid, Date.now());
    return json(res, 200, {
      ok: true,
      sid,
      ttlMs: SESSION_TTL_MS,
      megaOnline: true,
      sessions: sessions.size
    });
  }

  // isAlive
  if (req.method === "GET" && path === "/api/isAlive") {
    cleanupSessions();
    const sid = parsed.query.sid;
    if (!sid) return json(res, 400, { ok: false, error: "missing_sid" });
    sessions.set(String(sid), Date.now());
    return json(res, 200, {
      ok: true,
      n: Math.floor(Math.random() * 1000),
      ttlMs: SESSION_TTL_MS,
      megaOnline: true,
      sessions: sessions.size
    });
  }

  // link (debug)
  if (req.method === "GET" && path === "/api/link") {
    cleanupSessions();
    return json(res, 200, {
      megaOnline: true,
      lastPongMs: 123,
      rxLines: 999,
      teleLines: 999,
      lastRxMs: 123,
      lastRxLine: "{\"t\":\"tele\",\"rpm\":1234}",
      status: "sim_ok",
      sessions: sessions.size,
      ttlMs: SESSION_TTL_MS,
      standbySent: false
    });
  }

  // pruefplaene (aus Main_Doku.json)
  if (req.method === "GET" && path === "/api/pruefplaene") {
    return json(res, 200, {
      t: "plans",
      plans: [
        {
          id: 0,
          name: "Funktionstest lastfrei",
          steps: [
            {
              id: 0,
              name: "Elektrische Prüfung SAP/CCP",
              endpointUrl: "/api/cmd/seqcheckelectric",
              condition: null
            },
            {
              id: 1,
              name: "Sensordaten Validierung",
              endpointUrl: "/api/cmd/seqchecksensordata",
              condition: null
            },
            {
              id: 2,
              name: "Prüfung der Schaltung",
              endpointUrl: "/api/cmd/seqshifttest",
              condition: null
            },
            {
              id: 3,
              name: "Prüfung der Kupplungen",
              endpointUrl: "/api/cmd/sequenzSafe",
              condition: null
            },
            {
              id: 4,
              name: "Beschleunigungstest",
              endpointUrl: "/api/cmd/sequenzacctesthigh",
              condition: null
            },
            {
              id: 5,
              name: "Dichtheitsprüfung",
              endpointUrl: "/api/cmd/seqsealtest",
              condition: "Prüfen Sie das Getriebe auf sichtbare Undichtigkeiten und bestätigen Sie mit 'Weiter', falls keine Undichtigkeit vorliegt."
            }
          ]
        },
        {
          id: 1,
          name: "Lasttest mit Lastverteilung",
          steps: [
            {
              id: 0,
              name: "Beschleunigungstest inkl. Schaltverhalten",
              endpointUrl: "/api/cmd/seqaccshiftfast",
              condition: null
            },
            {
              id: 1,
              name: "Dichtheitsprüfung",
              endpointUrl: "/api/cmd/seqsealtest",
              condition: "Prüfen Sie die Bohrung A auf Undichtigkeit. Bestätigen Sie mit 'Weiter', falls keine Undichtigkeit vorliegt, ansonsten 'Abbruch'."
            }
          ]
        }
      ]
    });
  }

  // telemetry stream (SSE Proxy zum ESP32)
  if (req.method === "GET" && path === "/api/stream/telemetry") {
    sseHeaders(res);
    
    console.log("[Proxy] Verbinde zu ESP32 Telemetrie-Stream...");
    
    // EventSource zum ESP32
    const esp32Stream = new EventSource(`${ESP32_URL}/api/stream/telemetry`);
    
    esp32Stream.onopen = () => {
      console.log("[Proxy] ✅ ESP32 SSE verbunden");
    };
    
    // "SelaminAleykum" Event vom ESP32 empfangen und weiterleiten
    esp32Stream.addEventListener("SelaminAleykum", (event) => {
      sseSend(res, "SelaminAleykum", event.data);
    });
    
    // "telemetry" Event vom ESP32 empfangen und weiterleiten
    esp32Stream.addEventListener("telemetry", (event) => {
      sseSend(res, "telemetry", event.data);
    });
    
    // "keepalive" Event vom ESP32 empfangen und weiterleiten
    esp32Stream.addEventListener("keepalive", (event) => {
      sseSend(res, "keepalive", event.data || "{}");
    });
    
    esp32Stream.onerror = (err) => {
      console.error("[Proxy] ❌ ESP32 SSE Fehler:", err);
      esp32Stream.close();
      res.end();
    };
    
    // Cleanup bei Browser-Disconnect
    req.on("close", () => {
      console.log("[Proxy] Browser getrennt, schließe ESP32-Stream");
      esp32Stream.close();
      res.end();
    });
    
    return;
  }

  // cmd endpoints (proxy zum ESP32)
  if (path.startsWith("/api/cmd/")) {
    const esp32Url = `${ESP32_URL}${path}`;
    console.log(`[Proxy] Forwarding ${req.method} ${path} to ESP32...`);
    
    if (req.method === "GET") {
      fetch(esp32Url)
        .then(r => r.json())
        .then(data => json(res, 200, data))
        .catch(err => {
          console.error("[Proxy] ESP32 Fehler:", err);
          json(res, 500, { ok: false, error: "esp32_error" });
        });
      return;
    }
    
    if (req.method === "POST") {
      let body = "";
      req.on("data", chunk => body += chunk);
      req.on("end", () => {
        fetch(esp32Url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body
        })
          .then(r => r.json())
          .then(data => json(res, 200, data))
          .catch(err => {
            console.error("[Proxy] ESP32 Fehler:", err);
            json(res, 500, { ok: false, error: "esp32_error" });
          });
      });
      return;
    }
  }

  notFound(res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Proxy Server läuft auf http://127.0.0.1:${PORT}`);
  console.log(`📡 ESP32 Backend: ${ESP32_URL}`);
});