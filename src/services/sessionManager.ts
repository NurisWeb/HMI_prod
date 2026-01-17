// ============================================
// Session Manager - Session-ID Management
// ============================================

interface SessionData {
  sid: string;
  ttlMs: number;
  timestamp: number;
  megaOnline: boolean;
}

class SessionManager {
  private static STORAGE_KEY = 'pruefstand_session';
  private sessionData: SessionData | null = null;

  // Session aus Handshake-Response speichern
  saveSession(response: {
    sid: string;
    ttlMs: number;
    megaOnline: boolean;
  }): void {
    this.sessionData = {
      sid: response.sid,
      ttlMs: response.ttlMs,
      megaOnline: response.megaOnline,
      timestamp: Date.now(),
    };

    // In localStorage speichern
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          SessionManager.STORAGE_KEY,
          JSON.stringify(this.sessionData)
        );
        console.log('[SessionManager] Session gespeichert:', this.sessionData.sid);
      } catch (err) {
        console.error('[SessionManager] LocalStorage Fehler:', err);
      }
    }
  }

  // Session laden (z.B. nach Page-Reload)
  loadSession(): SessionData | null {
    if (this.sessionData) {
      // Prüfen ob noch gültig
      if (this.isValid()) {
        return this.sessionData;
      } else {
        this.clearSession();
        return null;
      }
    }

    // Aus localStorage laden
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(SessionManager.STORAGE_KEY);
        if (stored) {
          this.sessionData = JSON.parse(stored);
          
          // Prüfen ob noch gültig
          if (this.isValid()) {
            console.log('[SessionManager] Session aus LocalStorage geladen:', this.sessionData?.sid);
            return this.sessionData;
          } else {
            this.clearSession();
          }
        }
      } catch (err) {
        console.error('[SessionManager] LocalStorage Parse-Fehler:', err);
        this.clearSession();
      }
    }

    return null;
  }

  // Aktuell gültige Session-ID holen
  getSessionId(): string | null {
    const session = this.loadSession();
    return session?.sid ?? null;
  }

  // Session-Daten holen
  getSession(): SessionData | null {
    return this.loadSession();
  }

  // Prüfen ob Session noch gültig ist
  isValid(): boolean {
    if (!this.sessionData) return false;

    const now = Date.now();
    const elapsed = now - this.sessionData.timestamp;
    
    // Session ist gültig wenn noch innerhalb TTL
    return elapsed < this.sessionData.ttlMs;
  }

  // Session löschen
  clearSession(): void {
    this.sessionData = null;
    
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SessionManager.STORAGE_KEY);
        console.log('[SessionManager] Session gelöscht');
      } catch (err) {
        console.error('[SessionManager] LocalStorage Fehler:', err);
      }
    }
  }

  // Session-ID als Header für Requests
  getAuthHeader(): Record<string, string> {
    const sid = this.getSessionId();
    return sid ? { 'X-Session-ID': sid } : {};
  }
}

export const sessionManager = new SessionManager();
export default SessionManager;
