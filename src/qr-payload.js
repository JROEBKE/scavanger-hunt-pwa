export const QR_PAYLOAD_VERSION = 1;
const RACE_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const STATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_QR_URL_LENGTH = 2048;

export function getApplicationBaseUrl(locationLike) {
  const href = typeof locationLike === "string"
    ? locationLike
    : locationLike?.href;
  if (!href) {
    throw new TypeError("Die ungültige Einsatzadresse.");
  }
  const url = new URL("./", href);
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname))
  ) {
    throw new Error("Die Einsatzadresse muss HTTPS oder localhost verwenden.");
  }
  return url.href;
}

export function createQrPayloadUrl({
  applicationUrl,
  raceId,
  stationIdentifier,
  stationSecret
}) {
  if (typeof applicationUrl !== "string") {
    throw new TypeError("Die Anwendungsadresse ist ungültig.");
  }
  if (!raceId || !stationIdentifier || !stationSecret) {
    throw new TypeError("Race-ID, Stations-ID und Geheimnis sind erforderlich.");
  }

  const url = new URL("./index.html", applicationUrl);
  url.search = "";
  url.searchParams.set("v", String(QR_PAYLOAD_VERSION));
  url.searchParams.set("race", raceId);
  url.searchParams.set("station", stationIdentifier);
  url.hash = `#secret=${encodeURIComponent(stationSecret)}`;
  return url.toString();
}

export function parseQrPayloadUrl(payload) {
  if (typeof payload !== "string" || payload.length > MAX_QR_URL_LENGTH) {
    return null;
  }

  let url;
  try {
    url = new URL(payload);
  } catch {
    return null;
  }

  const isLocalHttp = url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !isLocalHttp) ||
    url.username ||
    url.password ||
    !url.pathname.endsWith("/index.html") ||
    Array.from(url.searchParams).length !== 3 ||
    ["v", "race", "station"].some((key) =>
      url.searchParams.getAll(key).length !== 1
    )
  ) {
    return null;
  }

  const version = Number(url.searchParams.get("v"));
  const raceId = url.searchParams.get("race");
  const stationIdentifier = url.searchParams.get("station");
  let secret = null;
  if (url.hash.startsWith("#secret=")) {
    const encodedSecret = url.hash.slice("#secret=".length);
    if (!/^[A-Za-z0-9._~%-]+$/.test(encodedSecret)) {
      return null;
    }
    try {
      secret = decodeURIComponent(encodedSecret);
    } catch {
      return null;
    }
  }

  if (
    version !== QR_PAYLOAD_VERSION ||
    typeof raceId !== "string" ||
    !RACE_ID_PATTERN.test(raceId) ||
    typeof stationIdentifier !== "string" ||
    !STATION_ID_PATTERN.test(stationIdentifier) ||
    typeof secret !== "string" ||
    secret.length === 0 ||
    secret.length > 512
  ) {
    return null;
  }
  return { version, raceId, stationIdentifier, secret };
}
