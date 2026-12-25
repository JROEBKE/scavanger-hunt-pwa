export function createRaceConfigJson(config) {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function downloadTextFile({
  text,
  fileName,
  mimeType,
  documentApi = document
}) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = documentApi.createElement("a");
  link.href = url;
  link.download = fileName;
  documentApi.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
