# Deploy-Anleitung für Prüfstand Dashboard

## Problem gelöst: Alle API-Calls gehen jetzt direkt zu 192.168.4.1

### Was wurde geändert:
1. ✅ WebSocket URL: `ws://192.168.4.1/ws`
2. ✅ EventSource URLs: `http://192.168.4.1/api/isAlive` und `/api/stream/telemetry`
3. ✅ API Base URL: `http://192.168.4.1`
4. ✅ Alle Astro SSR Proxy-Endpoints gelöscht

### Deploy-Schritte:

```bash
# 1. Neu builden (im Projekt-Root)
cd C:\Users\gns\Desktop\Projekte\humanmaschineinterface_astro
npm run build

# 2. Docker Container komplett neu bauen
cd docker
docker-compose down
docker-compose rm -f
docker-compose build --no-cache
docker-compose up -d

# 3. Im Browser: Hard-Refresh (Ctrl+Shift+R oder Ctrl+F5)
#    ODER Inkognito-Fenster neu öffnen

# 4. Browser-Konsole öffnen (F12) - du solltest sehen:
#    [API] POST http://192.168.4.1/api/handshake
```

### Wichtig!
- `--no-cache` beim Docker-Build ist ESSENTIELL!
- Hard-Refresh im Browser ist ESSENTIELL!
- Die IP `192.168.4.1` ist jetzt im JavaScript-Bundle eingebaut

### Debug:
Falls es immer noch nicht funktioniert, prüfe:
1. Ist der Docker-Container wirklich neu gebaut? `docker images | grep pruefstand`
2. Browser-Cache geleert? Inkognito-Modus testen!
3. Console-Log prüfen: Siehst du `[API] POST http://192.168.4.1/api/handshake`?
