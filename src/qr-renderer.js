import { qrcode } from "../vendor/qrcode.mjs";

export function createQrMatrix(payload) {
  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();

  const matrix = [];
  for (let row = 0; row < qr.getModuleCount(); row += 1) {
    const line = [];
    for (let column = 0; column < qr.getModuleCount(); column += 1) {
      line.push(qr.isDark(row, column));
    }
    matrix.push(line);
  }
  return matrix;
}

export function renderQrToCanvas(payload, canvas, size = 512) {
  const matrix = createQrMatrix(payload);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("QR-Vorschau kann in diesem Browser nicht dargestellt werden.");
  }

  const quietZone = 4;
  const moduleCount = matrix.length;
  const scale = size / (moduleCount + quietZone * 2);
  canvas.width = size;
  canvas.height = size;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  context.fillStyle = "#000000";

  for (let row = 0; row < moduleCount; row += 1) {
    for (let column = 0; column < moduleCount; column += 1) {
      if (matrix[row][column]) {
        context.fillRect(
          Math.floor((column + quietZone) * scale),
          Math.floor((row + quietZone) * scale),
          Math.ceil(scale),
          Math.ceil(scale)
        );
      }
    }
  }

  return matrix;
}
