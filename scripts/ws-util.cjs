// The bundled ws client only uses these two util.types checks. Node 8 has
// typed arrays, but exposes no util.types namespace. Keep this local to ws.
exports.types = {
  isAnyArrayBuffer: (value) =>
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer),
  isUint8Array: (value) => value instanceof Uint8Array,
};
