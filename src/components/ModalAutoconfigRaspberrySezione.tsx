import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  Copy,
  Check,
  Terminal,
  Wifi,
  Monitor,
  Megaphone,
  Calendar,
  ExternalLink,
  Eye,
  EyeOff,
  RotateCcw,
  Sliders,
  FileCode2,
  ShieldCheck,
  Nfc,
  KeyRound,
} from 'lucide-react';
import { SedeAssociativaCompleta } from '../types/adminTypes';
import {
  RaspberryKioskTargetMode,
  buildRaspberryTargetUrl,
  generaContenutoRaspberryConf,
  generaScriptAutoconfigRaspberry,
  getRaspberryScriptFilename,
  scaricaFileTestoLinux,
  slugifyNomeSedeFile,
} from '../utils/raspberryDisplayConfig';
import {
  generaCodiceRaspberrySede,
  maskCodiceRaspberry,
} from '../utils/raspberryNfc';
import { getConfiguredPublicUrl } from '../utils/publicUrl';

interface ModalAutoconfigRaspberrySezioneProps {
  isOpen: boolean;
  onClose: () => void;
  sede: SedeAssociativaCompleta | null;
  initialMode?: RaspberryKioskTargetMode;
  initialWifiOverride?: {
    ssid?: string;
    password?: string;
    sicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
    country?: string;
  };
  onNotifica?: (msg: string) => void;
}

export const ModalAutoconfigRaspberrySezione: React.FC<ModalAutoconfigRaspberrySezioneProps> = ({
  isOpen,
  onClose,
  sede,
  initialMode = 'bacheca_sezione',
  initialWifiOverride,
  onNotifica,
}) => {
  const [mode, setMode] = useState<RaspberryKioskTargetMode>(initialMode);
  const [baseUrl, setBaseUrl] = useState<string>(() => getConfiguredPublicUrl());
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [rotazioneSchermo, setRotazioneSchermo] = useState<'0' | '90' | '180' | '270'>('0');
  const [disattivaScreensaver, setDisattivaScreensaver] = useState<boolean>(true);
  const [nascondiCursore, setNascondiCursore] = useState<boolean>(true);
  const [riavvioNotturno, setRiavvioNotturno] = useState<boolean>(true);

  const [includiWifi, setIncludiWifi] = useState<boolean>(false);
  const [wifiSsid, setWifiSsid] = useState<string>('');
  const [wifiPassword, setWifiPassword] = useState<string>('');
  const [wifiSicurezza, setWifiSicurezza] = useState<'WPA-PSK' | 'SAE' | 'NONE'>('WPA-PSK');
  const [wifiCountry, setWifiCountry] = useState<string>('IT');
  const [mostraPassword, setMostraPassword] = useState<boolean>(false);

  const [includiLettoreNfc, setIncludiLettoreNfc] = useState<boolean>(true);
  const [nfcModalitaLettore, setNfcModalitaLettore] = useState<'entrambi' | 'hid_usb' | 'pcsc_usb'>('entrambi');
  const [raspberryCodiceSede, setRaspberryCodiceSede] = useState<string>('');
  const [mostraCodiceRpi, setMostraCodiceRpi] = useState<boolean>(false);

  const [editorAperto, setEditorAperto] = useState<boolean>(false);
  const [scriptPersonalizzato, setScriptPersonalizzato] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !sede) return;
    setMode(initialMode);
    setBaseUrl(getConfiguredPublicUrl());
    const ssid = (initialWifiOverride?.ssid ?? sede.wifiSsid ?? '').trim();
    const pass = initialWifiOverride?.password ?? sede.wifiPassword ?? '';
    const sec = initialWifiOverride?.sicurezza ?? sede.wifiSicurezza ?? 'WPA-PSK';
    const country = initialWifiOverride?.country ?? sede.wifiCountry ?? 'IT';
    setWifiSsid(ssid);
    setWifiPassword(pass);
    setWifiSicurezza(sec);
    setWifiCountry(country);
    setIncludiWifi(Boolean(ssid));
    setIncludiLettoreNfc(sede.raspberryNfcAttivo !== false);
    setNfcModalitaLettore(sede.raspberryNfcModalitaLettore || 'entrambi');
    setRaspberryCodiceSede(
      (sede.raspberryCodiceSede || '').trim().toUpperCase() ||
        generaCodiceRaspberrySede(sede.codice || sede.id)
    );
    setMostraCodiceRpi(false);
    setScriptPersonalizzato(null);
    setEditorAperto(false);
    setMostraPassword(false);
  }, [
    isOpen,
    sede?.id,
    sede?.raspberryCodiceSede,
    sede?.raspberryNfcAttivo,
    sede?.raspberryNfcModalitaLettore,
    initialMode,
    initialWifiOverride?.ssid,
    initialWifiOverride?.password,
    initialWifiOverride?.sicurezza,
    initialWifiOverride?.country,
  ]);

  const targetUrl = useMemo(() => {
    if (!sede) return '';
    return buildRaspberryTargetUrl(
      baseUrl.trim() || getConfiguredPublicUrl(),
      mode,
      sede.id,
      raspberryCodiceSede || undefined
    );
  }, [baseUrl, mode, sede, raspberryCodiceSede]);

  const filename = useMemo(() => {
    return getRaspberryScriptFilename(mode, sede?.nome);
  }, [mode, sede?.nome]);

  const scriptGenerato = useMemo(() => {
    if (!sede) return '';
    return generaScriptAutoconfigRaspberry({
      mode,
      sedeId: sede.id,
      sedeNome: sede.nome,
      baseUrl: baseUrl.trim() || getConfiguredPublicUrl(),
      raspberryCodiceSede: raspberryCodiceSede || undefined,
      includiLettoreNfc,
      nfcModalitaLettore,
      includiWifi,
      wifiSsid,
      wifiPassword,
      wifiSicurezza,
      wifiCountry,
      zoomPercent,
      rotazioneSchermo,
      disattivaScreensaver,
      nascondiCursore,
      riavvioNotturno,
    });
  }, [
    sede,
    mode,
    baseUrl,
    raspberryCodiceSede,
    includiLettoreNfc,
    nfcModalitaLettore,
    includiWifi,
    wifiSsid,
    wifiPassword,
    wifiSicurezza,
    wifiCountry,
    zoomPercent,
    rotazioneSchermo,
    disattivaScreensaver,
    nascondiCursore,
    riavvioNotturno,
  ]);

  const scriptFinale = scriptPersonalizzato !== null ? scriptPersonalizzato : scriptGenerato;

  if (!isOpen || !sede || typeof document === 'undefined') return null;

  const copiaTesto = (key: string, value: string) => {
    try {
      navigator.clipboard.writeText(value);
    } catch {}
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
  };

  const handleScarica = () => {
    scaricaFileTestoLinux(filename, scriptFinale);
    onNotifica?.(
      `✓ File "${filename}" scaricato per ${sede.nome}! Eseguilo sul Raspberry con: sudo bash ${filename}`
    );
  };

  const comandoInstallazione = `sudo bash ${filename}`;

  const modalContent = (
    <div
      className="fixed inset-0 z-[10060] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92dvh] bg-slate-900 border-2 border-cyan-500/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-[#141145] via-slate-900 to-[#141145] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Terminal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                File Autoconfigurante Raspberry Pi (.sh)
              </div>
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                {sede.nome}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer shrink-0"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body scorrevole */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* 1. Scelta Profilo / Destinazione in 1 clic */}
          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wide text-slate-300 block">
              1. Scegli cosa aprire automaticamente all&apos;accensione del Raspberry
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('bacheca_sezione');
                  setScriptPersonalizzato(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'bacheca_sezione'
                    ? 'bg-cyan-950/70 border-cyan-400 shadow-md shadow-cyan-500/20'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
                  <Megaphone className="w-4 h-4 shrink-0" />
                  <span>Bacheca di Sezione</span>
                </div>
                <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                  Schermo diviso 50/50 (Tutte + Sezione), ultime 5 notizie ogni 20s, senza PIN.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('tabellone_turni');
                  setScriptPersonalizzato(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'tabellone_turni'
                    ? 'bg-amber-950/60 border-amber-400 shadow-md shadow-amber-500/20'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span>Tabellone Turni</span>
                </div>
                <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                  Tabellone turni settimanale filtrato solo su questa sezione, auto-aggiornato senza PIN.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('display_completo');
                  setScriptPersonalizzato(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'display_completo'
                    ? 'bg-emerald-950/60 border-emerald-400 shadow-md shadow-emerald-500/20'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
                  <Monitor className="w-4 h-4 shrink-0" />
                  <span>Display Completo</span>
                </div>
                <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                  Vista completa Raspberry con bacheche + volontari presenti/usciti in sede.
                </p>
              </button>
            </div>
          </div>

          {/* 2. URL Pubblico & Link risultante */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Dominio / URL Pubblico App (modificabile)
                </label>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => {
                    setBaseUrl(e.target.value);
                    setScriptPersonalizzato(null);
                  }}
                  placeholder="https://croce-oro-massa-carrara.vercel.app"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Nome file che verrà scaricato
                </label>
                <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-amber-300 truncate">
                  {filename}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-300 truncate">
                {targetUrl}
              </div>
              <button
                type="button"
                onClick={() => copiaTesto('url', targetUrl)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'url' ? 'Copiato' : 'Copia URL'}</span>
              </button>
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
                title="Testa link nel browser"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Testa</span>
              </a>
            </div>
          </div>

          {/* 3. Impostazioni Schermo & Kiosk in pochi clic */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
            <div className="text-[11px] font-black uppercase tracking-wide text-slate-300 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span>2. Impostazioni Monitor &amp; Avvio Automatico</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-400 mb-1">
                  Zoom Pagina sul Monitor TV
                </label>
                <div className="grid grid-cols-5 gap-1">
                  {[80, 90, 100, 110, 125].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => {
                        setZoomPercent(z);
                        setScriptPersonalizzato(null);
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-mono font-black border cursor-pointer ${
                        zoomPercent === z
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-400 mb-1">
                  Orientamento Schermo
                </label>
                <select
                  value={rotazioneSchermo}
                  onChange={(e) => {
                    setRotazioneSchermo(e.target.value as '0' | '90' | '180' | '270');
                    setScriptPersonalizzato(null);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-cyan-400"
                >
                  <option value="0">Orizzontale standard (0°)</option>
                  <option value="90">Verticale ruotato a destra (90°)</option>
                  <option value="180">Orizzontale capovolto (180°)</option>
                  <option value="270">Verticale ruotato a sinistra (270°)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={disattivaScreensaver}
                  onChange={(e) => {
                    setDisattivaScreensaver(e.target.checked);
                    setScriptPersonalizzato(null);
                  }}
                  className="accent-cyan-500 w-3.5 h-3.5"
                />
                <span className="font-bold text-slate-200">Disattiva screensaver H24</span>
              </label>

              <label className="flex items-center gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={nascondiCursore}
                  onChange={(e) => {
                    setNascondiCursore(e.target.checked);
                    setScriptPersonalizzato(null);
                  }}
                  className="accent-cyan-500 w-3.5 h-3.5"
                />
                <span className="font-bold text-slate-200">Nascondi puntatore mouse</span>
              </label>

              <label className="flex items-center gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={riavvioNotturno}
                  onChange={(e) => {
                    setRiavvioNotturno(e.target.checked);
                    setScriptPersonalizzato(null);
                  }}
                  className="accent-cyan-500 w-3.5 h-3.5"
                />
                <span className="font-bold text-slate-200">Riavvio automatico 04:00</span>
              </label>
            </div>
          </div>

          {/* 3b. Lettore NFC & Codice Riconoscimento Automatico Sede */}
          <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/40 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div className="flex items-center gap-2">
                <Nfc className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-[11px] font-black uppercase text-emerald-300">
                    3. Lettore NFC Raspberry &amp; Riconoscimento Automatico Sede
                  </div>
                  <div className="text-[10px] text-slate-300">
                    Inserisce il codice univoco di <strong>{sede.nome}</strong> in <code>/etc/croceoro-raspberry.conf</code> e nell&apos;URL Kiosk: ogni timbratura NFC da questo Raspberry sarà validata automaticamente con la geolocalizzazione della sede (0 m).
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={includiLettoreNfc}
                onChange={(e) => {
                  setIncludiLettoreNfc(e.target.checked);
                  setScriptPersonalizzato(null);
                }}
                className="accent-emerald-400 w-4 h-4 shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-emerald-500/20">
              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-emerald-400" />
                  <span>Codice Univoco Raspberry Sede (auto-incluso)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-emerald-300 font-bold truncate">
                    {mostraCodiceRpi ? raspberryCodiceSede : maskCodiceRaspberry(raspberryCodiceSede)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMostraCodiceRpi((v) => !v)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title={mostraCodiceRpi ? 'Maschera codice' : 'Mostra codice in chiaro'}
                  >
                    {mostraCodiceRpi ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copiaTesto('rpiCode', raspberryCodiceSede)}
                    className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'rpiCode' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'rpiCode' ? 'OK' : 'Copia'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1">
                  Tipo Lettore NFC USB Collegato
                </label>
                <select
                  disabled={!includiLettoreNfc}
                  value={nfcModalitaLettore}
                  onChange={(e) => {
                    setNfcModalitaLettore(e.target.value as 'entrambi' | 'hid_usb' | 'pcsc_usb');
                    setScriptPersonalizzato(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-bold disabled:opacity-50"
                >
                  <option value="entrambi">Entrambi (USB HID Plug &amp; Play + PC/SC ACR122U)</option>
                  <option value="hid_usb">Solo USB HID (Emulazione Tastiera in Chromium)</option>
                  <option value="pcsc_usb">Solo USB PC/SC (Servizio Linux ACR122U / PN532)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[10px] text-emerald-300/90 font-bold">
                ✓ Smartphone con NFC attivo + Badge NFC supportati • Presenza immediata su Registro Timbrature e Display
              </span>
              <button
                type="button"
                onClick={() => {
                  const confName = `croceoro-raspberry-${slugifyNomeSedeFile(sede.nome)}.conf`;
                  const confContent = generaContenutoRaspberryConf({
                    sedeId: sede.id,
                    sedeNome: sede.nome,
                    raspberryCodiceSede,
                    raspberryNfcAttivo: includiLettoreNfc,
                    raspberryNfcModalitaLettore: nfcModalitaLettore,
                    baseUrl: baseUrl.trim() || getConfiguredPublicUrl(),
                    kioskUrl: targetUrl,
                  });
                  scaricaFileTestoLinux(confName, confContent);
                  onNotifica?.(`✓ File "${confName}" scaricato per ${sede.nome} (copialo in /etc/croceoro-raspberry.conf).`);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/45 text-emerald-200 border border-emerald-400/50 text-[10px] font-black flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Scarica solo .conf Sede</span>
              </button>
            </div>
          </div>

          {/* 4. Configurazione Wi-Fi Opzionale nello stesso file */}
          <div className="p-3 rounded-xl bg-slate-950/80 border border-sky-500/35 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-sky-400 shrink-0" />
                <div>
                  <div className="text-[11px] font-black uppercase text-sky-300">
                    4. Includi anche configurazione Wi-Fi della Sezione (opzionale)
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Disattiva se il Raspberry usa cavo Ethernet o è già connesso alla rete locale.
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={includiWifi}
                onChange={(e) => {
                  setIncludiWifi(e.target.checked);
                  setScriptPersonalizzato(null);
                }}
                className="accent-sky-400 w-4 h-4 shrink-0"
              />
            </label>

            {includiWifi && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">
                    Nome Rete Wi-Fi (SSID)
                  </label>
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => {
                      setWifiSsid(e.target.value);
                      setScriptPersonalizzato(null);
                    }}
                    placeholder="Es. CroceOro_Sezione"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-bold focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">
                    Password Wi-Fi
                  </label>
                  <div className="relative">
                    <input
                      type={mostraPassword ? 'text' : 'password'}
                      disabled={wifiSicurezza === 'NONE'}
                      value={wifiSicurezza === 'NONE' ? '' : wifiPassword}
                      onChange={(e) => {
                        setWifiPassword(e.target.value);
                        setScriptPersonalizzato(null);
                      }}
                      placeholder={wifiSicurezza === 'NONE' ? 'Rete aperta' : 'Password rete'}
                      className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
                    />
                    {wifiSicurezza !== 'NONE' && (
                      <button
                        type="button"
                        onClick={() => setMostraPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {mostraPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">
                    Sicurezza Wi-Fi
                  </label>
                  <select
                    value={wifiSicurezza}
                    onChange={(e) => {
                      setWifiSicurezza(e.target.value as 'WPA-PSK' | 'SAE' | 'NONE');
                      setScriptPersonalizzato(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-bold"
                  >
                    <option value="WPA-PSK">WPA / WPA2-PSK</option>
                    <option value="SAE">WPA3 (SAE)</option>
                    <option value="NONE">Rete Aperta</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">
                    Paese Wi-Fi
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={wifiCountry}
                    onChange={(e) => {
                      setWifiCountry(e.target.value.toUpperCase());
                      setScriptPersonalizzato(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white uppercase"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5. Anteprima & Modifica diretta del file .sh */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditorAperto((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {editorAperto
                    ? 'Nascondi Editor Diretto Script .sh'
                    : 'Visualizza / Modifica Testo Script .sh'}
                </span>
              </button>

              {scriptPersonalizzato !== null && (
                <button
                  type="button"
                  onClick={() => setScriptPersonalizzato(null)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Ripristina Script Generato</span>
                </button>
              )}
            </div>

            {editorAperto && (
              <textarea
                value={scriptFinale}
                onChange={(e) => setScriptPersonalizzato(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-[11px] font-mono text-emerald-300 leading-relaxed focus:outline-none focus:border-cyan-400"
              />
            )}
          </div>

          {/* Istruzioni rapide */}
          <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-[10.5px] text-slate-300 space-y-1">
            <div className="font-black text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Come installarlo sul Raspberry Pi (1 comando):</span>
            </div>
            <p>
              Copia il file <code className="text-amber-300">{filename}</code> sul Raspberry (chiavetta USB o SSH) ed eseguilo dal terminale con:{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                {comandoInstallazione}
              </code>
              . Poi riavvia con <code className="text-slate-200">sudo reboot</code>: il display aprirà automaticamente la pagina a schermo intero senza PIN.
            </p>
          </div>
        </div>

        {/* Footer Azioni */}
        <div className="px-4 py-3 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copiaTesto('cmd', comandoInstallazione)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'cmd' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'cmd' ? 'Comando Copiato' : 'Copia Comando'}</span>
            </button>
            <button
              type="button"
              onClick={() => copiaTesto('script', scriptFinale)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'script' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <FileCode2 className="w-3.5 h-3.5 text-cyan-300" />}
              <span>{copiedKey === 'script' ? 'Script Copiato' : 'Copia Script'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleScarica}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-lg shadow-cyan-500/20 active:scale-95 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Scarica File .sh Autoconfigurante</span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
