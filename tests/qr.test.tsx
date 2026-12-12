import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { encode } from 'uqr';
import { expect, it } from 'vitest';
import { QrCode } from '../src/components/QrCode';

it('combines the QR modules into one path without losing any cells', () => {
  const url = 'http://192.168.0.2:12345/pair?n=abc';
  const root = document.createElement('div');
  const dispose = render(() => <QrCode value={url} />, root);
  try {
    flush();
    const { data, size } = encode(url, { ecc: 'M', border: 4 });
    const matrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    const path = root.querySelector('path')!.getAttribute('d')!;
    for (const match of path.matchAll(/M(\d+) (\d+)H(\d+)v1H\1Z/g)) {
      matrix[Number(match[2])]!.fill(true, Number(match[1]), Number(match[3]));
    }
    expect(matrix).toEqual(data.map((row) => row.map(Boolean)));
    expect(root.querySelectorAll('svg > *')).toHaveLength(2);
  } finally {
    dispose();
  }
});
