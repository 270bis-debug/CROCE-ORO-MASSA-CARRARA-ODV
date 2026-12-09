import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, X, RotateCw, Check, RefreshCw, AlertTriangle, Image as ImageIcon } from 'lucide-react';

interface ModalScattaFotoFotocameraProps {
  aperta: boolean;
  titolo?: string;
  onChiudi: () => void;
  onFotoScattata: (file: File) => void;
  onFallbackGalleria?: () => void;
}

export const ModalScattaFotoFotocamera: React.FC<ModalScattaFotoFotocameraProps> = ({
  aperta,
  titolo = 'Scatta Foto con Fotocamera',
  onChiudi,
  onFotoScattata,
  onFallbackGalleria,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [avvioInCorso, setAvvioInCorso] = useState(false);
  const [erroreCamera, setErroreCamera] = useState<string | null>(null);
  const [anteprimaDataUrl, setAnteprimaDataUrl] = useState<string | null>(null);
  const [fotoBlob, setFotoBlob] = useState<Blob | null>(null);

  const fermaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const avviaCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      fermaStream();
      setErroreCamera(null);
      setAvvioInCorso(true);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setAvvioInCorso(false);
        setErroreCamera(
          'Questo browser non supporta la fotocamera integrata diretta. Usa il pulsante "Fotocamera Nativa" o carica una foto dalla galleria.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          // Fallback generico (es. webcam PC che non supporta facingMode environment)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              const videoInputs = devices.filter((d) => d.kind === 'videoinput');
              setHasMultipleCameras(videoInputs.length > 1);
            })
            .catch(() => {});
        }
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErroreCamera(
            'Permesso fotocamera negato dal dispositivo/browser. Consenti l\'accesso alla fotocamera oppure usa la Fotocamera Nativa / Galleria.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErroreCamera('Nessuna fotocamera rilevata su questo dispositivo. Puoi caricare una foto dalla galleria.');
        } else {
          setErroreCamera(
            'Impossibile avviare l\'anteprima fotocamera. Puoi comunque usare "Fotocamera Nativa" o caricare dalla galleria.'
          );
        }
      } finally {
        setAvvioInCorso(false);
      }
    },
    [fermaStream]
  );

  useEffect(() => {
    if (!aperta) {
      fermaStream();
      setAnteprimaDataUrl(null);
      setFotoBlob(null);
      setErroreCamera(null);
      return;
    }
    if (!anteprimaDataUrl) {
      void avviaCamera(facingMode);
    }
    return () => {
      fermaStream();
    };
  }, [aperta, facingMode, anteprimaDataUrl, avviaCamera, fermaStream]);

  const handleScatta = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setAnteprimaDataUrl(dataUrl);
    canvas.toBlob(
      (blob) => {
        if (blob) setFotoBlob(blob);
      },
      'image/jpeg',
      0.88
    );
    fermaStream();
  };

  const handleConfermaFoto = () => {
    if (fotoBlob) {
      const file = new File([fotoBlob], `foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
      fermaStream();
      onFotoScattata(file);
      onChiudi();
      return;
    }
    if (anteprimaDataUrl) {
      // Fallback conversione sincrona da dataURL se toBlob non ha ancora risolto
      fetch(anteprimaDataUrl)
        .then((r) => r.blob())
        .then((blob) => {
          const file = new File([blob], `foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
          fermaStream();
          onFotoScattata(file);
          onChiudi();
        })
        .catch(() => {});
    }
  };

  const handleRiprova = () => {
    setAnteprimaDataUrl(null);
    setFotoBlob(null);
  };

  const handleCambiaFotocamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  if (!aperta) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titolo}
      className="modal-active fixed inset-0 z-[160] bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="bg-slate-900 border-2 border-amber-500/70 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <h3 className="text-xs sm:text-sm font-black uppercase text-white tracking-wide truncate">
              {titolo}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              fermaStream();
              onChiudi();
            }}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport Fotocamera / Anteprima */}
        <div className="p-3 sm:p-4 space-y-3 overflow-y-auto">
          <canvas ref={canvasRef} className="hidden" />
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) {
                fermaStream();
                onFotoScattata(f);
                onChiudi();
              }
            }}
          />

          {erroreCamera ? (
            <div className="p-4 rounded-2xl bg-red-950/40 border border-red-500/50 text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-xs text-slate-200 leading-relaxed">{erroreCamera}</p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Fotocamera Nativa</span>
                </button>
                {onFallbackGalleria && (
                  <button
                    type="button"
                    onClick={() => {
                      fermaStream();
                      onChiudi();
                      onFallbackGalleria();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>Carica da Galleria</span>
                  </button>
                )}
              </div>
            </div>
          ) : anteprimaDataUrl ? (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-500/60 bg-black flex items-center justify-center max-h-[55vh]">
                <img src={anteprimaDataUrl} alt="Foto scattata" className="w-full max-h-[55vh] object-contain" />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRiprova}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Riscatta</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfermaFoto}
                  className="flex-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Usa Questa Foto</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-black aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                {avvioInCorso && (
                  <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center text-xs font-bold text-amber-300">
                    Avvio fotocamera in corso...
                  </div>
                )}
                {hasMultipleCameras && !avvioInCorso && (
                  <button
                    type="button"
                    onClick={handleCambiaFotocamera}
                    className="absolute top-2.5 right-2.5 px-2.5 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Cambia fotocamera (anteriore/posteriore)"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                    <span>Cambia Camera</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] uppercase cursor-pointer"
                  title="Usa l'app fotocamera nativa del telefono"
                >
                  Camera Nativa
                </button>
                <button
                  type="button"
                  disabled={avvioInCorso}
                  onClick={handleScatta}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs uppercase flex items-center justify-center gap-2 shadow-lg cursor-pointer active:scale-95 transition-all"
                >
                  <Camera className="w-4 h-4" />
                  <span>Scatta Foto</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
