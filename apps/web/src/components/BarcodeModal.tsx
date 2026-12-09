import React, { useEffect, useRef, useState } from 'react';
import type { ProductDetailsResponse } from '@home-stock/shared';
import { Camera, Minus, PackagePlus, QrCode, Search, X } from 'lucide-react';
import { api } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  onUpdated: (msg: string) => void;
}

const DEMO_BARCODES = [
  { code: '8901262010016', label: 'Amul Taaza Milk' },
  { code: '8901262150026', label: 'Fresh Paneer' },
  { code: '8901725111014', label: 'Aashirvaad Atta' },
  { code: '8901052001012', label: 'Tata Tea Gold' },
];

export const BarcodeModal: React.FC<Props> = ({ open, onClose, onUpdated }) => {
  const [barcode, setBarcode] = useState('');
  const [result, setResult] = useState<ProductDetailsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setResult(null);
      setError(null);
    }
  }, [open]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const lookup = async (code: string) => {
    if (!code.trim()) return;
    setError(null);
    try {
      const det = await api.lookupByBarcode(code.trim());
      setResult(det);
    } catch (err: any) {
      setResult(null);
      setError(err.message || 'Barcode not found');
    }
  };

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const Detector = (window as any).BarcodeDetector;
      if (Detector && videoRef.current) {
        const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128', 'qr_code'] });
        const scanLoop = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0) {
              const raw = codes[0].rawValue;
              setBarcode(raw);
              stopCamera();
              await lookup(raw);
              return;
            }
          } catch {
            // keep scanning
          }
          if (streamRef.current) requestAnimationFrame(scanLoop);
        };
        requestAnimationFrame(scanLoop);
      }
    } catch (err: any) {
      setError(err.message || 'Could not access device camera');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0d1411] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Barcode Scanner & Lookup</h2>
              <p className="text-xs text-zinc-400">Scan EAN/UPC or enter code manually</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookup(barcode);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Scan or type barcode (e.g. 8901262010016)"
              className="flex-1 rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 font-mono-num text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Search className="h-4 w-4" />
              Find
            </button>
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-zinc-200 hover:bg-white/10"
              title="Toggle camera barcode scanner"
            >
              <Camera className="h-4 w-4" />
            </button>
          </form>

          {cameraActive && (
            <div className="overflow-hidden rounded-2xl border border-emerald-500/30 bg-black">
              <video ref={videoRef} className="h-48 w-full object-cover" muted playsInline />
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {DEMO_BARCODES.map((b) => (
              <button
                key={b.code}
                onClick={() => {
                  setBarcode(b.code);
                  lookup(b.code);
                }}
                className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
              >
                {b.label} · <span className="font-mono-num text-zinc-400">{b.code}</span>
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {result && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold text-white">{result.product.name}</h3>
                  <p className="text-xs text-zinc-400">
                    {result.location?.name} · In stock:{' '}
                    <span className="font-mono-num font-semibold text-emerald-300">
                      {result.stock_amount} {result.quantity_unit_stock?.name_plural || result.quantity_unit_stock?.name}
                    </span>
                  </p>
                </div>
                {result.next_due_date && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono-num text-[11px] text-zinc-300">
                    BBD {result.next_due_date}
                  </span>
                )}
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  onClick={async () => {
                    await api.addProductStock(result.product.id, { amount: 1 });
                    await lookup(barcode);
                    onUpdated(`Added 1x ${result.product.name} via barcode`);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  <PackagePlus className="h-4 w-4" />
                  +1 Purchase
                </button>
                <button
                  onClick={async () => {
                    await api.consumeProductStock(result.product.id, { amount: 1 });
                    await lookup(barcode);
                    onUpdated(`Consumed 1x ${result.product.name} via barcode`);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Minus className="h-4 w-4" />
                  -1 Consume
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
