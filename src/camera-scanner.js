import { strings } from "./ui/strings.js";

if (typeof self !== "undefined" && typeof globalThis.jsQR !== "function") {
  await import("../vendor/jsQR.js");
}

export class CameraScannerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CameraScannerError";
    this.code = code;
  }
}

export function createCameraScanner({
  videoElement,
  onPayload,
  onStatus = () => {},
  mediaDevices = globalThis.navigator?.mediaDevices,
  barcodeDetectorConstructor = globalThis.BarcodeDetector,
  qrDecoder = globalThis.jsQR,
  documentApi = globalThis.document,
  requestAnimationFrameImpl = globalThis.requestAnimationFrame,
  cancelAnimationFrameImpl = globalThis.cancelAnimationFrame
}) {
  let stream = null;
  let detector = null;
  let canvas = null;
  let canvasContext = null;
  let active = false;
  let frameHandle = null;
  let lastPayload = "";
  let lastPayloadTime = 0;

  function stopTracks() {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
    videoElement.pause?.();
    videoElement.srcObject = null;
  }

  async function decodeFrame() {
    if (detector) {
      const results = await detector.detect(videoElement);
      return results[0]?.rawValue ?? null;
    }
    if (!videoElement.videoWidth || !videoElement.videoHeight) {
      return null;
    }

    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;
    canvasContext.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
    return qrDecoder(canvasContext.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    ).data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  }

  function scheduleFrame() {
    if (!active) {
      return;
    }

    frameHandle = requestAnimationFrameImpl(async (timestamp) => {
      frameHandle = null;
      if (!active) {
        return;
      }

      try {
        const payload = await decodeFrame();
        if (!payload) {
          lastPayload = "";
        } else if (payload !== lastPayload || timestamp - lastPayloadTime >= 1200) {
          lastPayload = payload;
          lastPayloadTime = timestamp;
          const accepted = await onPayload(payload);
          if (accepted) {
            await close();
            return;
          }
        }
      } catch {
        onStatus("scan-failed");
      }

      scheduleFrame();
    });
  }

  async function close() {
    active = false;
    if (frameHandle !== null) {
      cancelAnimationFrameImpl(frameHandle);
      frameHandle = null;
    }
    stopTracks();
  }

  async function start() {
    if (active || stream) {
      return false;
    }
    if (typeof mediaDevices?.getUserMedia !== "function") {
      throw new CameraScannerError(
        "camera-unavailable",
        strings.cameraUnavailable
      );
    }
    if (typeof requestAnimationFrameImpl !== "function") {
      throw new CameraScannerError(
        "camera-unavailable",
        strings.cameraUnavailable
      );
    }

    active = true;
    try {
      stream = await mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } }
      });
    } catch (error) {
      active = false;
      if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
        throw new CameraScannerError(
          "camera-permission-denied",
          strings.cameraPermissionDenied
        );
      }
      throw new CameraScannerError(
        "camera-unavailable",
        strings.cameraUnavailable
      );
    }

    if (!active) {
      stopTracks();
      return false;
    }

    try {
      videoElement.srcObject = stream;
      videoElement.playsInline = true;
      videoElement.muted = true;
      await videoElement.play();
    } catch {
      await close();
      throw new CameraScannerError(
        "camera-unavailable",
        strings.cameraUnavailable
      );
    }

    if (typeof barcodeDetectorConstructor === "function") {
      try {
        const formats = typeof barcodeDetectorConstructor.getSupportedFormats === "function"
          ? await barcodeDetectorConstructor.getSupportedFormats()
          : null;
        if (!formats || formats.includes("qr_code")) {
          detector = new barcodeDetectorConstructor({ formats: ["qr_code"] });
        }
      } catch {
        detector = null;
      }
    }

    if (!detector) {
      if (typeof qrDecoder !== "function") {
        await close();
        throw new CameraScannerError(
          "camera-unavailable",
          strings.cameraUnavailable
        );
      }
      canvas = documentApi.createElement("canvas");
      canvasContext = canvas.getContext("2d", { willReadFrequently: true });
      if (!canvasContext) {
        await close();
        throw new CameraScannerError(
          "camera-unavailable",
          strings.cameraUnavailable
        );
      }
    }

    scheduleFrame();
    return true;
  }

  return {
    start,
    close,
    get active() {
      return active;
    }
  };
}
