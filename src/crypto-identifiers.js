export function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function generateRandomBytes(byteLength = 16, cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Kryptografisch sichere Zufallswerte sind nicht verfügbar.");
  }
  if (!Number.isInteger(byteLength) || byteLength < 16) {
    throw new RangeError("Mindestens 128 Bit Zufall sind erforderlich.");
  }
  const bytes = new Uint8Array(byteLength);
  cryptoApi.getRandomValues(bytes);
  return bytes;
}

export function generateRandomToken(
  byteLength = 16,
  cryptoApi = globalThis.crypto
) {
  return bytesToBase64Url(generateRandomBytes(byteLength, cryptoApi));
}

export async function sha256Hex(value, cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.subtle?.digest) {
    throw new Error("SHA-256 ist in diesem Browser nicht verfügbar.");
  }
  const bytes = new TextEncoder().encode(value);
  const digest = await cryptoApi.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
