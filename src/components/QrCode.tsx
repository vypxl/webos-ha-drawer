import { createMemo } from 'solid-js';
import { encode } from 'uqr';

export interface QrCodeProps {
  value: string;
  size?: number;
}

export function QrCode(props: QrCodeProps) {
  const qr = createMemo(() => {
    const result = encode(props.value, { ecc: 'M', border: 2 });
    const rects: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < result.size; y++) {
      const row = result.data[y];
      if (!row) continue;
      for (let x = 0; x < result.size; x++) {
        if (row[x]) {
          rects.push({ x, y });
        }
      }
    }
    return { size: result.size, rects };
  });

  const px = () => props.size ?? 248;

  return (
    <svg
      width={px()}
      height={px()}
      viewBox={`0 0 ${qr().size} ${qr().size}`}
      shape-rendering="crispEdges"
      role="img"
      aria-label="Home Assistant pairing QR code"
    >
      <rect width={qr().size} height={qr().size} fill="#ffffff" />
      {qr().rects.map((cell) => (
        <rect x={cell.x} y={cell.y} width={1} height={1} fill="#0b1120" />
      ))}
    </svg>
  );
}
