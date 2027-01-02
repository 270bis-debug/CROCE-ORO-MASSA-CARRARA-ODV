import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  Save,
  Unplug,
  X,
} from 'lucide-react';
import {
  DropboxConfig,
  DropboxStatus,
  disconnectDropbox,
  fetchDropboxAuthUrl,
  getDropboxStatus,
  isTrustedOAuthOrigin,
  saveDropboxConfig,
} from '../../utils/dropboxClient';

interface ModalConfigDropboxProps {
  status: DropboxStatus;
  onStatusChange: (next: DropboxStatus) => void;
  onChiudi: () => void;
  onFeedback: (msg: string) => void;
}

export const ModalConfigDropbox: React.FC<ModalConfigDropboxProps> = ({
  status,
  onStatusChange,
  onChiudi,
  onFeedback,
}) => {
  const [connecting, setConnecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [copiatoUri, setCopiatoUri] = useState(false);

  const [enabled, setEnabled] = useState<boolean>(status.config.enabled);
  const [folderNote, setFolderNote] = useState<string>(status.config.folderNote);
  const [folderRicevute, setFolderRicevute] = useState<string>(status.config.folderRicevute);
  const [dividiPerAnno, setDividiPerAnno] = useState<boolean>(status.config.dividiPerAnno);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    setEnabled(status.config.enabled);
    setFolderNote(status.config.folderNote);
    setFolderRicevute(status.config.folderRicevute);
    setDividiPerAnno(status.config.dividiPerAnno);
  }, [status.config]);

  useEffect(() => {
    const refreshStatus = async () => {
      try {
        const fresh = await getDropboxStatus();
        onStatusChange(fresh);
      } catch {
        // Ignora errori transitori
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setErrore(null);
        refreshStatus().then(() => {
          onFeedback('Account Dropbox collegato con successo.');
        });
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setErrore(event.data?.error || 'Collegamento Dropbox non riuscito.');
      }
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChiudi();
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('keydown', handleEsc);
      stopPolling();
    };
  }, [onChiudi, onFeedback, onStatusChange]);

  const handleConnetti = async () => {
    setErrore(null);
    setConnecting(true);
    try {
      const authUrl = await fetchDropboxAuthUrl();
      // Apri direttamente l'URL di autorizzazione Dropbox (mai una rotta interna del container)
      const popup = window.open(authUrl, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setErrore('Consenti i popup nel browser per collegare il tuo account Dropbox.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const fresh = await getDropboxStatus();
          onStatusChange(fresh);
          if (fresh.connected) {
            onFeedback('Account Dropbox collegato con successo.');
          }
        } catch {
          // Ignora errori transitori alla chiusura manuale
        }
      }, 500);
    } catch (err: any) {
      setConnecting(false);
      setErrore(err?.message || 'Impossibile avviare la connessione con Dropbox.');
    }
  };

  const handleDisconnetti = async () => {
    setErrore(null);
    setDisconnecting(true);
    try {
      await disconnectDropbox();
      const fresh = await getDropboxStatus();
      onStatusChange(fresh);
      onFeedback('Account Dropbox disconnesso.');
    } catch (err: any) {
      setErrore(err?.message || 'Errore durante la disconnessione da Dropbox.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSalvaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrore(null);
    setSaving(true);
    try {
      const nextCfg: DropboxConfig = {
        enabled,
        folderNote,
        folderRicevute,
        dividiPerAnno,
      };
      const saved = await saveDropboxConfig(nextCfg);
      onStatusChange({ ...status, config: saved });
      onFeedback('Cartelle Dropbox salvate correttamente.');
    } catch (err: any) {
      setErrore(err?.message || 'Errore nel salvataggio delle impostazioni Dropbox.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopiaUri = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiatoUri(true);
      window.setTimeout(() => setCopiatoUri(false), 2000);
    } catch {
      // Fallback silenzioso
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border-2 border-sky-500/50 rounded-3xl w-full max-w-lg p-5 shadow-2xl space-y-4 text-slate-200 max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-950 border border-sky-500/50 text-sky-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
                Archivio Automatico Dropbox
              </h3>
              <p className="text-[11px] text-slate-400">
                Salva in automatico i PDF di Ricevute e Note di Debito su Dropbox
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            title="Chiudi (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stato connessione */}
        <div
          className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 flex-wrap ${
            status.connected
              ? 'bg-emerald-950/40 border-emerald-500/40'
              : 'bg-slate-950 border-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {status.connected ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <Unplug className="w-5 h-5 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-black text-white uppercase">
                {status.connected ? 'Dropbox collegato' : 'Dropbox non collegato'}
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {status.connected
                  ? status.accountEmail || status.accountName || 'Account attivo'
                  : status.configured
                    ? 'Clicca "Connetti Dropbox" per autorizzare il salvataggio dei PDF.'
                    : 'Configura prima DROPBOX_CONFIG (APP_KEY:APP_SECRET) nelle variabili d’ambiente.'}
              </div>
            </div>
          </div>

          {status.connected ? (
            <button
              type="button"
              onClick={handleDisconnetti}
              disabled={disconnecting}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/50 text-slate-200 hover:text-rose-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {disconnecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              <span>Disconnetti</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnetti}
              disabled={connecting || !status.configured}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              {connecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              <span>{connecting ? 'In attesa...' : 'Connetti Dropbox'}</span>
            </button>
          )}
        </div>

        {/* Avviso se le credenziali app Dropbox non sono ancora configurate */}
        {!status.configured && (
          <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3 text-[11px] text-amber-100 space-y-2">
            <div className="flex items-start gap-2 font-bold text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Configurazione iniziale richiesta</span>
            </div>
            <p className="leading-relaxed">
              Per attivare il collegamento crea un&apos;app su Dropbox Developers con permessi{' '}
              <strong>files.content.write</strong> e <strong>account_info.read</strong>, imposta la{' '}
              <strong>singola variabile</strong>{' '}
              <code className="font-mono text-amber-200">DROPBOX_CONFIG</code> nel formato{' '}
              <code className="font-mono text-amber-200">APP_KEY:APP_SECRET</code> nelle variabili
              d&apos;ambiente (in alternativa <code className="font-mono text-amber-200">DROPBOX_CLIENT_ID</code> e{' '}
              <code className="font-mono text-amber-200">DROPBOX_CLIENT_SECRET</code>), e aggiungi questo Redirect URI:
            </p>
            <div className="flex items-center gap-2 bg-slate-950 border border-amber-500/30 rounded-xl px-2.5 py-1.5">
              <code className="text-[10.5px] font-mono text-sky-300 truncate flex-1">
                {callbackUrl}
              </code>
              <button
                type="button"
                onClick={handleCopiaUri}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiatoUri ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiatoUri ? 'Copiato' : 'Copia'}</span>
              </button>
            </div>
          </div>
        )}

        {errore && (
          <div className="bg-red-950/70 border border-red-500/50 text-red-200 rounded-xl px-3 py-2 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errore}</span>
          </div>
        )}

        {/* Preferenze cartelle Dropbox */}
        <form onSubmit={handleSalvaConfig} className="space-y-3 text-xs border-t border-slate-800 pt-3">
          <label className="flex items-start gap-2.5 bg-slate-950 border border-slate-800 rounded-2xl p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="mt-0.5 accent-sky-500 w-4 h-4"
            />
            <div>
              <div className="font-bold text-white">Salva automaticamente all&apos;emissione</div>
              <div className="text-[11px] text-slate-400">
                Quando salvi o invii una nuova Nota di Debito o Ricevuta, carica subito una copia PDF su Dropbox.
              </div>
            </div>
          </label>

          <div className="space-y-2.5">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1.5 mb-1">
                <FolderOpen className="w-3.5 h-3.5 text-purple-400" />
                <span>Cartella Note di Debito</span>
              </label>
              <input
                type="text"
                value={folderNote}
                onChange={(e) => setFolderNote(e.target.value)}
                placeholder="/CroceOro_Contabilita/Note_Di_Debito"
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1.5 mb-1">
                <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cartella Ricevute</span>
              </label>
              <input
                type="text"
                value={folderRicevute}
                onChange={(e) => setFolderRicevute(e.target.value)}
                placeholder="/CroceOro_Contabilita/Ricevute"
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-sky-500"
              />
            </div>

            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={dividiPerAnno}
                onChange={(e) => setDividiPerAnno(e.target.checked)}
                className="accent-sky-500"
              />
              <span>
                Crea automaticamente la sottocartella per anno (es.{' '}
                <code className="font-mono text-sky-300">.../2026/</code>)
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onChiudi}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salva Cartelle</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
