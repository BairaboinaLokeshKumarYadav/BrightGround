export async function loadTickets(url) {
  const response = await fetch(url, { cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Reports unavailable (${response.status}).`);
  if (!Array.isArray(result.reports)) throw new Error("The reports service returned an invalid response.");
  return { tickets: result.reports };
}

export async function submitReport(report, url) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Report could not be saved (${response.status}).`);
  return result;
}
