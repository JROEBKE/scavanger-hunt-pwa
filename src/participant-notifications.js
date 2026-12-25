import { strings } from "./ui/strings.js";

export function getSuccessfulEventMessage({
  result,
  station,
  previousIntermediateCount
}) {
  if (!result?.changed || !station) {
    return null;
  }
  if (station.kind === "start") {
    return strings.startSuccess;
  }
  if (station.kind === "finish") {
    return result.session?.status === "completed" ? strings.finishSuccess : null;
  }
  if (station.kind !== "station") {
    return null;
  }
  if (previousIntermediateCount === 0) {
    return strings.firstStationSuccess(station.number);
  }
  return strings.subsequentStationSuccess(station.number);
}
