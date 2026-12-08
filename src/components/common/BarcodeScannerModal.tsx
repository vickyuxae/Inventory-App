import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, QrCode, Search, Upload, X } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { formatNumber } from '../../services/storage';
import { Material } from '../../types/inventory';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  title?: string;
  onClose: () => void;
  onSelectMaterial?: (material: Material) => void;
  onCodeDetected?: (code: string) => void;
}

interface BarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  title = 'Scan Material Barcode / Lookup SKU',
  onClose,
  onSelectMaterial,
  onCodeDetected,
}) => {
  const { materials, units } = useInventory();
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.code])), [units]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [detectedCode, setDetectedCode] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCameraError(null);
      setDetectedCode(null);
      setManualQuery('');
      return;
    }
    const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    setDetectorSupported(Boolean(ctor));
  }, [isOpen, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleDetectedValue = useCallback(
    (rawValue: string) => {
      const cleaned = rawValue.trim();
      if (!cleaned) return;
      setDetectedCode(cleaned);
      setManualQuery(cleaned);

      const exactMatch = materials.find(
        (m) =>
          m.materialCode.toLowerCase() === cleaned.toLowerCase() ||
          m.id.toLowerCase() === cleaned.toLowerCase()
      );
      if (exactMatch && onSelectMaterial) {
        stopCamera();
        onSelectMaterial(exactMatch);
        onClose();
        return;
      }
      if (onCodeDetected) {
        stopCamera();
        onCodeDetected(cleaned);
        onClose();
      }
    },
    [materials, onClose, onCodeDetected, onSelectMaterial, stopCamera]
  );

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available in this browser or requires a secure HTTPS connection.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 40);

      const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (Ctor) {
        const detector = new Ctor({
          formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'qr_code', 'upc_a', 'upc_e'],
        });
        let lastScan = 0;
        const tick = async (ts: number) => {
          if (!streamRef.current) return;
          if (videoRef.current && videoRef.current.readyState >= 2 && ts - lastScan > 250) {
            lastScan = ts;
            try {
              const found = await detector.detect(videoRef.current);
              const val = found[0]?.rawValue;
              if (val) {
                handleDetectedValue(val);
                return;
              }
            } catch {
              // Ignore single-frame detection errors
            }
          }
          rafRef.current = window.requestAnimationFrame((nextTs) => void tick(nextTs));
        };
        rafRef.current = window.requestAnimationFrame((nextTs) => void tick(nextTs));
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in browser settings or enter the material code below.'
          : 'Unable to open rear camera. You can still upload a barcode photo or search by Material Code below.';
      setCameraError(msg);
      stopCamera();
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      setCameraError(
        'Automatic image barcode decoding is not supported by this browser. Enter the printed material code below.'
      );
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Ctor();
      const results = await detector.detect(bitmap);
      bitmap.close?.();
      if (results[0]?.rawValue) {
        handleDetectedValue(results[0].rawValue);
      } else {
        setCameraError('No readable barcode or QR code detected in the captured image.');
      }
    } catch {
      setCameraError('Could not read barcode from image. Try searching by Material Code below.');
    }
  };

  const matchedMaterials = useMemo(() => {
    const q = manualQuery.trim().toLowerCase();
    const active = materials.filter((m) => m.status === 'Active');
    if (!q) return active.slice(0, 6);
    return active
      .filter(
        (m) =>
          m.materialCode.toLowerCase().includes(q) ||
          m.materialName.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [manualQuery, materials]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[#9A5B25]" aria-hidden="true" />
            <h2 id="barcode-scanner-title" className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-lg p-2 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Camera Preview Area */}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-950 dark:border-stone-800">
            {cameraActive ? (
              <div className="relative aspect-video w-full">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-28 w-56 rounded-xl border-2 border-[#D48B4B]/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white hover:bg-black cursor-pointer"
                >
                  Stop Camera
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-8 text-center">
                <Camera className="h-8 w-8 text-stone-400" aria-hidden="true" />
                <div className="text-xs text-stone-300">
                  Use your device camera to scan material shelf labels, QR codes, or supplier barcodes.
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Open Camera Scanner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-stone-700 bg-stone-900 px-3.5 py-2 text-xs font-medium text-stone-200 hover:bg-stone-800 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Capture / Upload Photo</span>
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {!detectorSupported && cameraActive && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              Live barcode auto-detection is not supported in this browser; read the code from the camera preview and select the material below.
            </div>
          )}

          {cameraError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              {cameraError}
            </div>
          )}

          {detectedCode && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
              Detected Code: <strong className="font-mono">{detectedCode}</strong>
            </div>
          )}

          {/* Quick SKU / Code Lookup */}
          <div>
            <label htmlFor="scanner-sku-input" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              Or Enter / Search Material Code
            </label>
            <div className="relative mt-1.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="scanner-sku-input"
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Type code (e.g. WD-OAK-44) or material name..."
                className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-base sm:text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>

          <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
            {matchedMaterials.length === 0 ? (
              <div className="p-4 text-center text-xs text-stone-500 dark:text-stone-400">
                No active materials match &ldquo;{manualQuery}&rdquo;.
              </div>
            ) : (
              matchedMaterials.map((mat) => {
                const uCode = unitMap.get(mat.unitId) ?? '';
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => {
                      stopCamera();
                      onSelectMaterial?.(mat);
                      onCodeDetected?.(mat.materialCode);
                      onClose();
                    }}
                    className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-stone-50 dark:hover:bg-[#252320] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                        {mat.materialCode}
                      </div>
                      <div className="truncate text-xs font-medium text-stone-900 dark:text-stone-100">
                        {mat.materialName}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xs text-stone-600 dark:text-stone-300">
                      {formatNumber(mat.currentStock)} {uCode}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
