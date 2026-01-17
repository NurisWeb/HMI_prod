ich hab den telemetry endpoint nochmal angepasst. der war falsch der stream hat sich von alleine zu gemacht.

hier ist mein source von der esp, kopier das in dein projekt und sag deiner ki das er anhand dem backend entsprechend dem telemetry api endpunkt aufbauen soll


#include <Arduino.h>
#include <ESP8266WiFi.h>
#include <ESPAsyncWebServer.h>
#include <vector>

AsyncWebServer server(80);
AsyncEventSource events("/api/stream/telemetry");

static String lineBuf;
unsigned long lastPingMs = 0;
unsigned long lastPongMs = 0;
static String lastRxLine;
static uint32_t teleLines = 0;
static unsigned long lastRxMs = 0;
static uint32_t rxLines = 0;
static bool plansCollect = false;
static String plansAcc;

bool megaOnline = false;

// Cache für Prüfpläne
static String lastPlansJson;
static unsigned long lastPlansTs = 0;
static bool awaitingPlans = false;

// Status-Text statt Serial.println (weil Serial nach swap zum Mega geht!)
static String linkStatus;

// AP Settings
const char *AP_SSID = "7DCL750_PRUEFSTAND";
const char *AP_PASS = "12345678";  // mind. 8 Zeichen

// --- SSE (AsyncWebServer, chunked) ---
//static uint32_t sseDrops = 0;  // wenn Queue zu groß wird
static unsigned long lastSseKeepalive = 0;

// ---- Sessions / Keepalive (Multi-Session) ----
struct SessionEntry {
  String sid;
  uint32_t lastSeenMs;
};

static std::vector<SessionEntry> sessions;
static const uint32_t SESSION_TTL_MS = 10000;   // 10s: robust bei WLAN
static const uint32_t SAFEOFF_GRACE_MS = 2000;  // 2s extra bevor standby
static uint32_t lastAnySessionMs = 0;
static bool standbySent = false;
static uint32_t aliveCounter = 0;
static void requestPlansFromMega(bool force = false);

// ------------------------------------------------------------

// CORS helper
static void addCors(AsyncWebServerResponse *res) {
  res->addHeader("Access-Control-Allow-Origin", "*");
  res->addHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res->addHeader("Access-Control-Allow-Headers", "Content-Type");
}

static String jsonEscape(const String &in) {
  String out;
  out.reserve(in.length() + 10);
  for (size_t i = 0; i < in.length(); i++) {
    char c = in[i];
    switch (c) {
      case '\\': out += "\\\\"; break;
      case '"': out += "\\\""; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if ((uint8_t)c < 0x20) { /* drop */
        } else out += c;
    }
  }
  return out;
}

// Hilfsfunktion: sendet einen Command an Mega
static void sendCmdToMega(const String &cmd) {
  String c = cmd;
  c.trim();
  if (c.length() == 0) return;
  Serial.print(c);
  Serial.print('\n');
}

// ---- UART line handler (Mega -> ESP) ----
static void handleSerialLine(const String &line) {
  lastRxLine = line;
  lastRxMs = millis();
  rxLines++;

  if (line == "esp_pong") {
  megaOnline = true;
  lastPongMs = millis();
  linkStatus = "pong";
  if (lastPlansJson.length() == 0 && !awaitingPlans) {
    requestPlansFromMega(true);
  }
    return;
  }

  if (line == "__PLANS_BEGIN__") {
    plansCollect = true;
    plansAcc = "";
    linkStatus = "plans_begin";
    return;
  }

  if (line == "__PLANS_END__") {
    plansCollect = false;
    lastPlansJson = plansAcc;
    lastPlansTs = millis();
    awaitingPlans = false;
    linkStatus = "plans_rx";
    return;
  }

  if (plansCollect) {
    if (plansAcc.length() < 9500) {          // harte Grenze
      plansAcc += line;
    } else {
      plansCollect = false;
      plansAcc = "";
      awaitingPlans = false;
      linkStatus = "plans_too_big_drop";
    }
    return;
  }



  if (line.indexOf("\"t\":\"tele\"") >= 0) {
    teleLines++;
    events.send(line.c_str(), "telemetry", millis());
    return;
  }


  // Plans Response
  if (line.indexOf("\"t\":\"plans\"") >= 0 || line.startsWith("{\"plans\"")) {
    lastPlansJson = line;
    lastPlansTs = millis();
    awaitingPlans = false;
    linkStatus = "plans_rx";
    return;
  }
}

static unsigned long lastPlansReqMs = 0;
static uint8_t plansReqTries = 0;

static void requestPlansFromMega(bool force) {
  if (!megaOnline) return;

  unsigned long now = millis();

  if (awaitingPlans) {
    if (!force && (now - lastPlansReqMs) < 1500) return;
    if (plansReqTries >= 10) {
      awaitingPlans = false;
      linkStatus = "plans_req_giveup";
      return;
    }
  } else {
    plansReqTries = 0;
  }

  awaitingPlans = true;
  plansReqTries++;
  lastPlansReqMs = now;

  Serial.print("plans\n");
  linkStatus = String("plans_req_") + plansReqTries;
}

// ---- SID + Session Handling ----
static String makeSid() {
  uint32_t x = (uint32_t)ESP.getCycleCount() ^ ((uint32_t)micros() << 1) ^ (uint32_t)random(0xFFFFFFFF);

  char buf[9];
  snprintf(buf, sizeof(buf), "%08lx", (unsigned long)x);
  return String(buf);
}

static void touchSession(const String &sid) {
  uint32_t now = millis();
  lastAnySessionMs = now;

  for (auto &e : sessions) {
    if (e.sid == sid) {
      e.lastSeenMs = now;
      return;
    }
  }

  // RAM-Schutz: max Sessions
  const size_t MAX_SESS = 10;
  if (sessions.size() >= MAX_SESS) {
    // Drop oldest
    size_t oldestIdx = 0;
    uint32_t oldest = sessions[0].lastSeenMs;
    for (size_t i = 1; i < sessions.size(); i++) {
      if (sessions[i].lastSeenMs < oldest) {
        oldest = sessions[i].lastSeenMs;
        oldestIdx = i;
      }
    }
    sessions.erase(sessions.begin() + oldestIdx);
  }

  sessions.push_back({ sid, now });
}

static void cleanupSessionsAndMaybeStandby() {
  uint32_t now = millis();

  // stale Sessions entfernen
  for (int i = (int)sessions.size() - 1; i >= 0; --i) {
    if ((uint32_t)(now - sessions[i].lastSeenMs) > SESSION_TTL_MS) {
      sessions.erase(sessions.begin() + i);
    }
  }

  // Standby nur, wenn:
  // - mindestens einmal eine Session existiert hat (lastAnySessionMs != 0)
  // - aktuell KEINE Sessions aktiv sind
  // - TTL+Grace seit der letzten Session vergangen ist
  if (sessions.empty()) {
    if (lastAnySessionMs != 0 && (uint32_t)(now - lastAnySessionMs) > (SESSION_TTL_MS + SAFEOFF_GRACE_MS)) {

      if (!standbySent) {
        sendCmdToMega("standby");
        linkStatus = "standby_alive_timeout";
        standbySent = true;
      }
    }
  } else {
    // wieder Sessions da -> erneute Standby-Auslösung erlauben
    standbySent = false;
  }
}

// ------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  delay(50);
  plansAcc.reserve(9000);

  // UART0 auf D7/D8 legen (weg vom CH340)
  Serial.swap();
  delay(50);

  // RNG etwas anstupsen
  randomSeed((uint32_t)ESP.getCycleCount() ^ (uint32_t)micros());

  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS);

  // SSE endpoint
  events.onConnect([](AsyncEventSourceClient *client) {
    // optional: CORS ist bei SSE i.d.R. egal, aber wir senden ein hello
    client->send("{}", "SelaminAleykum", millis());
  });
  server.addHandler(&events);

  lineBuf.reserve(9000);
  lastPlansJson.reserve(9000);

  // --- NEW: Handshake ---
  server.on("/api/handshake", HTTP_GET, [](AsyncWebServerRequest *req) {
    if (!megaOnline) {
      auto *res = req->beginResponse(503, "application/json",
                                     "{\"ok\":false,\"error\":\"mega_offline\"}");
      addCors(res);
      req->send(res);
      return;
    }

    String sid = makeSid();
    touchSession(sid);

    String body = "{";
    body += "\"ok\":true";
    body += ",\"sid\":\"" + sid + "\"";
    body += ",\"ttlMs\":" + String(SESSION_TTL_MS);
    body += ",\"megaOnline\":true";
    body += ",\"sessions\":" + String((uint32_t)sessions.size());
    body += "}";

    auto *res = req->beginResponse(200, "application/json", body);
    addCors(res);
    req->send(res);
  });

  // --- NEW: isAlive ---
  server.on("/api/isAlive", HTTP_GET, [](AsyncWebServerRequest *req) {
    if (!req->hasParam("sid")) {
      auto *res = req->beginResponse(400, "application/json",
                                     "{\"ok\":false,\"error\":\"missing_sid\"}");
      addCors(res);
      req->send(res);
      return;
    }

    if (!megaOnline) {
      auto *res = req->beginResponse(503, "application/json",
                                     "{\"ok\":false,\"error\":\"mega_offline\"}");
      addCors(res);
      req->send(res);
      return;
    }

    String sid = req->getParam("sid")->value();
    sid.trim();
    if (sid.length() == 0) {
      auto *res = req->beginResponse(400, "application/json",
                                     "{\"ok\":false,\"error\":\"empty_sid\"}");
      addCors(res);
      req->send(res);
      return;
    }

    touchSession(sid);
    aliveCounter++;

    String body = "{";
    body += "\"ok\":true";
    body += ",\"n\":" + String(aliveCounter);
    body += ",\"ttlMs\":" + String(SESSION_TTL_MS);
    body += ",\"megaOnline\":true";
    body += ",\"sessions\":" + String((uint32_t)sessions.size());
    body += "}";

    auto *res = req->beginResponse(200, "application/json", body);
    addCors(res);
    req->send(res);
  });

  // Link Debug
  server.on("/api/link", HTTP_GET, [](AsyncWebServerRequest *req) {
    String body = "{";
    body += "\"megaOnline\":" + String(megaOnline ? "true" : "false");
    body += ",\"lastPongMs\":" + String(lastPongMs);
    body += ",\"rxLines\":" + String(rxLines);
    body += ",\"teleLines\":" + String(teleLines);
    body += ",\"lastRxMs\":" + String(lastRxMs);
    body += ",\"lastRxLine\":\"" + jsonEscape(lastRxLine) + "\"";
    body += ",\"status\":\"" + jsonEscape(linkStatus) + "\"";
    body += ",\"sessions\":" + String((uint32_t)sessions.size());
    body += ",\"ttlMs\":" + String(SESSION_TTL_MS);
    body += ",\"standbySent\":" + String(standbySent ? "true" : "false");
    body += ",\"freeHeap\":" + String(ESP.getFreeHeap());
    body += ",\"maxFreeBlock\":" + String(ESP.getMaxFreeBlockSize());
    body += ",\"heapFrag\":" + String(ESP.getHeapFragmentation());
    body += ",\"resetReason\":\"" + jsonEscape(ESP.getResetReason()) + "\"";
    body += "}";
    auto *res = req->beginResponse(200, "application/json", body);
    addCors(res);
    req->send(res);
  });

  // Health
  server.on("/api/health", HTTP_GET, [](AsyncWebServerRequest *req) {
    auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
    addCors(res);
    req->send(res);
  });

  // GET Prüfpläne (cached)
  server.on("/api/pruefplaene", HTTP_GET, [](AsyncWebServerRequest *req) {
    if (lastPlansJson.length() == 0) {
      requestPlansFromMega();
      auto *res = req->beginResponse(503, "application/json",
                                     "{\"ok\":false,\"error\":\"plans not ready yet\"}");
      addCors(res);
      req->send(res);
      return;
    }

    if ((millis() - lastPlansTs) > 30000) {
      requestPlansFromMega();
    }

    auto *res = req->beginResponse(200, "application/json", lastPlansJson);
    addCors(res);
    req->send(res);
  });

  // --- NEW: startManual / stopManual (GET, synchron) ---
  server.on("/api/cmd/startManual", HTTP_GET, [](AsyncWebServerRequest *req) {
    if (!megaOnline) {
      auto *res = req->beginResponse(503, "application/json",
                                     "{\"ok\":false,\"error\":\"mega_offline\"}");
      addCors(res);
      req->send(res);
      return;
    }

    // startet manual mode am Mega #include "StatusText.h"
    sendCmdToMega("startmanual");
    linkStatus = "startmanual_req";

    auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
    addCors(res);
    req->send(res);
  });

  server.on("/api/cmd/stopManual", HTTP_GET, [](AsyncWebServerRequest *req) {
    if (!megaOnline) {
      auto *res = req->beginResponse(503, "application/json",
                                     "{\"ok\":false,\"error\":\"mega_offline\"}");
      addCors(res);
      req->send(res);
      return;
    }

    sendCmdToMega("stopmanual");
    linkStatus = "stopmanual_req";

    auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
    addCors(res);
    req->send(res);
  });

  // --- Manual: setGear ---
server.on("/api/cmd/setGear", HTTP_GET, [](AsyncWebServerRequest *req) {
  if (!req->hasParam("gear")) {
    auto *res = req->beginResponse(400, "application/json", "{\"ok\":false,\"error\":\"missing_gear\"}");
    addCors(res); req->send(res); return;
  }
  if (!megaOnline) {
    auto *res = req->beginResponse(503, "application/json", "{\"ok\":false,\"error\":\"mega_offline\"}");
    addCors(res); req->send(res); return;
  }
  if (req->hasParam("sid")) touchSession(req->getParam("sid")->value());

  String gear = req->getParam("gear")->value();
  gear.trim();

  // erlaubte Werte grob validieren (N,R,1..7)
  String u = gear; u.toUpperCase();
  bool ok =
    (u == "N" || u == "R" ||
     u == "1" || u == "2" || u == "3" || u == "4" || u == "5" || u == "6" || u == "7");

  if (!ok) {
    auto *res = req->beginResponse(400, "application/json", "{\"ok\":false,\"error\":\"invalid_gear\"}");
    addCors(res); req->send(res); return;
  }

  sendCmdToMega(String("setgear=") + u);

  auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
  addCors(res); req->send(res);
});

// --- NEW: setFuMotorFreq (GET) ---
server.on("/api/cmd/setFuMotorFreq", HTTP_GET, [](AsyncWebServerRequest *req) {
  if (!megaOnline) {
    auto *res = req->beginResponse(503, "application/json",
                                   "{\"ok\":false,\"error\":\"mega_offline\"}");
    addCors(res);
    req->send(res);
    return;
  }

  if (!req->hasParam("rpm")) {
    auto *res = req->beginResponse(400, "application/json",
                                   "{\"ok\":false,\"error\":\"missing_rpm\"}");
    addCors(res);
    req->send(res);
    return;
  }

  String rpm = req->getParam("rpm")->value();
  rpm.trim();
  if (rpm.length() == 0) {
    auto *res = req->beginResponse(400, "application/json",
                                   "{\"ok\":false,\"error\":\"empty_rpm\"}");
    addCors(res);
    req->send(res);
    return;
  }

  // wir schicken RPM als Zahl an den Mega
  sendCmdToMega(String("setfumotorfreq=") + rpm);
  linkStatus = "cmd_setFuMotorFreq";

  auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
  addCors(res);
  req->send(res);
});

// --- NEW: stop (GET) ---
server.on("/api/cmd/stop", HTTP_GET, [](AsyncWebServerRequest *req) {
  if (!megaOnline) {
    auto *res = req->beginResponse(503, "application/json",
                                   "{\"ok\":false,\"error\":\"mega_offline\"}");
    addCors(res);
    req->send(res);
    return;
  }

  sendCmdToMega("stop");
  linkStatus = "cmd_stop";

  auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
  addCors(res);
  req->send(res);
});

// --- NEW: stop (GET) ---
server.on("/api/cmd/seqsensorvalidation", HTTP_GET, [](AsyncWebServerRequest *req) {
  if (!megaOnline) {
    auto *res = req->beginResponse(503, "application/json",
                                   "{\"ok\":false,\"error\":\"mega_offline\"}");
    addCors(res);
    req->send(res);
    return;
  }

  sendCmdToMega("seqsensorvalidation");
  linkStatus = "seqsensorvalidation";

  auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
  addCors(res);
  req->send(res);
});

// --- NEW: stop (GET) ---
server.on("/api/cmd/seqclutchoilpressuretest", HTTP_GET, [](AsyncWebServerRequest *req) {
  if (!megaOnline) {
    auto *res = req->beginResponse(503, "application/json",
                                   "{\"ok\":false,\"error\":\"mega_offline\"}");
    addCors(res);
    req->send(res);
    return;
  }

  sendCmdToMega("seqclutchoilpressuretest");
  linkStatus = "seqclutchoilpressuretest";

  auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
  addCors(res);
  req->send(res);
});


  // REST cmd routes
  server.on("^\\/api\\/cmd\\/([A-Za-z0-9_\\-]+)$", HTTP_POST, [](AsyncWebServerRequest *req) {
    String cmdName = req->pathArg(0);
    sendCmdToMega(cmdName);

    auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
    addCors(res);
    req->send(res);
  });

  server.on(
    "/api/cmd", HTTP_POST,
    [](AsyncWebServerRequest *req) {},  // onRequest unused
    NULL,
    [](AsyncWebServerRequest *req, uint8_t *data, size_t len, size_t index, size_t total) {
      String cmd;
      cmd.reserve(len + 2);
      for (size_t i = 0; i < len; i++) cmd += (char)data[i];
      cmd.trim();

      if (cmd.length() > 0) sendCmdToMega(cmd);

      auto *res = req->beginResponse(200, "application/json", "{\"ok\":true}");
      addCors(res);
      req->send(res);
    });

  // CORS preflight + 404
  server.onNotFound([](AsyncWebServerRequest *req) {
    if (req->method() == HTTP_OPTIONS) {
      auto *res = req->beginResponse(204);
      addCors(res);
      req->send(res);
      return;
    }
    auto *res = req->beginResponse(404, "application/json", "{\"error\":\"not found\"}");
    addCors(res);
    req->send(res);
  });

  server.begin();

  // Cache füllen
  requestPlansFromMega();
  linkStatus = "boot";
}

void loop() {
  unsigned long now = millis();

  // Ping alle 1000 ms
  if (now - lastPingMs > 1000) {
    lastPingMs = now;
    Serial.print("esp_ping\n");  // geht nach swap über D8
  }

  // Timeout -> OFFLINE
  if (megaOnline && (now - lastPongMs > 3000)) {
    megaOnline = false;
    linkStatus = "mega_offline";
  }

  // UART lesen (von D7)
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (lineBuf.length() > 0) {
        handleSerialLine(lineBuf);
        lineBuf = "";
      }
    } else if (c != '\r') {
      lineBuf += c;
      if (lineBuf.length() > 8192) {
  linkStatus = "rx_line_too_long_drop";
  lineBuf = "";
}

    }
  }

  if (megaOnline && lastPlansJson.length() == 0) {
    requestPlansFromMega(false);
  }

  // SSE Keepalive
  if (now - lastSseKeepalive > 15000) {
    lastSseKeepalive = now;
    events.send("{}", "keepalive", millis());
  }


  // Sessions aufräumen + ggf. Standby auslösen
  static uint32_t lastSessChk = 0;
  if ((uint32_t)(now - lastSessChk) > 250) {
    lastSessChk = now;
    cleanupSessionsAndMaybeStandby();
  }
}