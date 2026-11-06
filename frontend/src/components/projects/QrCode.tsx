'use client';

import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

type QrCodeProps = {
  /** The text encoded, usually the public URL of the project. */
  value: string;
  /** Drawing resolution in pixels; the displayed size follows the parent (the canvas fills it). */
  size: number;
};

/** A QR code drawn in the browser on a `<canvas>`, navy on white. */
export default function QrCode({ value, size }: QrCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    QRCode.toCanvas(canvas, value, {
      width: size,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#172554', light: '#ffffff' },
    }).then(() => {
      // toCanvas pins the CSS size to `size` px; let the parent decide the displayed size instead.
      canvas.style.removeProperty('width');
      canvas.style.removeProperty('height');
    }).catch(() => {
      // A value too long for a QR code: leave the canvas blank rather than break the screen.
    });
  }, [value, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      role="img"
      aria-label="Cod QR spre pagina proiectului"
      className="block h-full w-full"
    />
  );
}
