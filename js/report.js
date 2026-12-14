import { submitReport } from "./api.js";
import { config } from "./config.js";

const form = document.querySelector("#report-form");
const locationField = document.querySelector("#issue-location");
const latitudeField = document.querySelector("#issue-lat");
const longitudeField = document.querySelector("#issue-lng");
const locationConsent = document.querySelector("#public-location-consent");
const feedback = document.querySelector("#report-feedback");

function setLocation(latitude, longitude, label = "Public map pin") {
  latitudeField.value = Number(latitude).toFixed(5);
  longitudeField.value = Number(longitude).toFixed(5);
  locationField.value = `${label} · ${latitudeField.value}, ${longitudeField.value}`;
  locationConsent.checked = false;
}

document.querySelector("#use-location").addEventListener("click", () => {
  if (!navigator.geolocation) {
    feedback.textContent = "Location services aren't available in this browser. You can still submit without a location.";
    feedback.classList.add("error");
    return;
  }
  const button = document.querySelector("#use-location");
  button.disabled = true;
  button.textContent = "Finding…";
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      setLocation(coords.latitude, coords.longitude, "Device location");
      document.querySelector("#location-help").textContent = "This exact coordinate pin will be public if you confirm and submit.";
      button.disabled = false;
      button.textContent = "Use my location";
    },
    (error) => {
      feedback.textContent = error.code === error.PERMISSION_DENIED
        ? "Location permission was denied. You can continue without a location."
        : "Couldn't get your location. You can continue without a location.";
      feedback.classList.add("error");
      button.disabled = false;
      button.textContent = "Use my location";
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
  );
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  feedback.classList.remove("error");
  const data = new FormData(form);
  const report = {
    id: `local-${Date.now()}`,
    type: String(data.get("type")),
    note: String(data.get("note") || "").trim(),
    latitude: data.get("latitude") || null,
    longitude: data.get("longitude") || null,
    publicLocationConsent: data.get("publicLocationConsent") === "on",
    website: String(data.get("website") || "")
  };
  if (!report.type) {
    feedback.textContent = "Choose an issue type before saving.";
    feedback.classList.add("error");
    return;
  }
  if ((report.latitude || report.longitude) && !report.publicLocationConsent) {
    feedback.textContent = "Confirm that the exact location can be shown publicly before submitting.";
    feedback.classList.add("error");
    locationConsent.focus();
    return;
  }

  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Saving…";
  try {
    await submitReport(report, config.reportsApiUrl);
    feedback.textContent = report.latitude
      ? "Report saved. Your exact location pin is now public on the map."
      : "Report saved securely. Thank you for helping improve the park.";
    form.reset();
    locationField.value = "";
    document.querySelector("#location-help").textContent = "Optional. A shared location appears as an exact public map pin.";
    document.dispatchEvent(new CustomEvent("tickets:updated"));
  } catch (error) {
    feedback.textContent = error.message;
    feedback.classList.add("error");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Save report <svg class="icon icon-inline" aria-hidden="true"><use href="#icon-arrow-up-right"></use></svg>';
  }
});
