import { createMemo } from 'solid-js';
import { encode } from 'uqr';

export interface QrCodeProps {
  value: string;
  size?: number;
}

export function QrCode(props: QrCodeProps) {
  const qr = createMemo(() => {
    const result = encode(props.value, { ecc: 'M', border: 4 });
    // Draw each run of dark modules as one closed subpath.
    let path = '';
    result.data.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        if (!row[x]) {
          x++;
          continue;
        }
        const start = x;
        while (row[x]) x++;
        path += `M${start} ${y}H${x}v1H${start}Z`;
      }
    });
    return { size: result.size, path };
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
      <path d={qr().path} fill="#0b1120" />
    </svg>
  );
}
