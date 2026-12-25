import { strings } from "./ui/strings.js";
import { validateRaceConfig } from "./race-config.js";

const status = document.querySelector("#status");
const raceDetails = document.querySelector("#race-details");
const raceName = document.querySelector("#race-name");
const stationCount = document.querySelector("#station-count");

async function loadRaceConfig() {
  try {
    const response = await fetch("./race.config.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const config = await response.json();
    const validation = validateRaceConfig(config);

    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    status.textContent = strings.sampleConfigLoaded;
    raceDetails.hidden = false;
    raceName.textContent = config.name;
    stationCount.textContent = strings.stationCount(config.stations.length);
  } catch (error) {
    console.error(error);
    status.textContent = strings.configLoadError;
  }
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Service-Worker-Registrierung fehlgeschlagen", error);
    });
  });
}

loadRaceConfig();
