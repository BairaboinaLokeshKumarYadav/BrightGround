import { config } from "./config.js";
import { loadTickets } from "./api.js";
import { initParkStatus } from "./map.js";
import { initLanding } from "./landing.js";
import "./report.js";

const toast = document.querySelector("#toast");
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3500);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function ticketStatusClass(status) {
  return String(status).toLowerCase().replaceAll(" ", "-");
}

function renderTickets(tickets) {
  const list = document.querySelector("#ticket-list");
  const visibleTickets = [...tickets].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const fixed = visibleTickets.filter((ticket) => ["Fixed", "Resident Confirmed"].includes(ticket.status)).length;
  document.querySelector("#open-count").textContent = String(visibleTickets.length - fixed);
  document.querySelector("#fixed-count").textContent = String(fixed);

  if (!visibleTickets.length) {
    list.innerHTML = '<tr><td colspan="4" class="empty-state">No reports yet. Add the first lighting issue above.</td></tr>';
    return;
  }
  list.innerHTML = visibleTickets.map((ticket) => {
    const location = ticket.zone || (ticket.latitude && ticket.longitude
      ? `${ticket.latitude}, ${ticket.longitude}` : "Location not provided");
    return `<tr>
      <td>${escapeHtml(ticket.type)}<span class="ticket-subtitle">Community report</span></td>
      <td>${escapeHtml(location)}</td>
      <td>${formatDate(ticket.createdAt)}</td>
      <td><span class="status-pill ${ticketStatusClass(ticket.status)}">${escapeHtml(ticket.status)}</span></td>
    </tr>`;
  }).join("");
}

function updateClock() {
  const now = new Date();
  document.querySelector("#local-time").textContent = new Intl.DateTimeFormat("en-IN", {
    timeZone: config.timezone, hour: "numeric", minute: "2-digit", hour12: true
  }).format(now);
  const localHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, hour: "2-digit", hour12: false }).format(now));
  document.querySelector("#evening-message").textContent = localHour >= 17
    ? "Evening status: check before you go"
    : "Daytime · evening check starts at 5:30 PM";
}

function downloadCsv(tickets) {
  const rows = [["Type", "Zone or coordinates", "Reported", "Status", "Note"]];
  for (const ticket of tickets) {
    rows.push([
      ticket.type,
      ticket.zone || [ticket.latitude, ticket.longitude].filter(Boolean).join(", "),
      ticket.createdAt,
      ticket.status,
      ticket.note || ""
    ]);
  }
  const csv = rows.map((row) => row.map((field) => {
    let value = String(field);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(value)) value = `'${value}`;
    return `"${value.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "after-sunset-lighting-reports.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

async function start() {
  updateClock();
  initLanding();
  window.setInterval(updateClock, 30000);

  const navToggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector("#primary-nav");
  navToggle.addEventListener("click", () => {
    const expanded = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!expanded));
    nav.classList.toggle("open", !expanded);
  });
  nav.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      nav.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
    }
  });

  initParkStatus();
  const [ticketResult] = await Promise.allSettled([loadTickets(config.reportsApiUrl)]);
  if (ticketResult.status === "fulfilled") {
    renderTickets(ticketResult.value.tickets);
    document.querySelector("#ticket-message").textContent = "Public reports omit exact locations and resident notes.";
  } else {
    document.querySelector("#ticket-list").innerHTML = `<tr><td colspan="4" class="empty-state">${escapeHtml(ticketResult.reason.message)}</td></tr>`;
    document.querySelector("#ticket-message").textContent = "Reports could not be loaded. Please try again later.";
  }

  const refreshPublicReports = async () => {
    try {
      const updated = await loadTickets(config.reportsApiUrl);
      renderTickets(updated.tickets);
      document.querySelector("#ticket-message").textContent = "Public reports omit exact locations and resident notes.";
    } catch (error) {
      document.querySelector("#ticket-message").textContent = error.message;
    }
  };
  document.addEventListener("tickets:updated", refreshPublicReports);
  window.setInterval(() => {
    if (!document.hidden) refreshPublicReports();
  }, 60000);
  document.querySelector("#export-csv").addEventListener("click", async () => {
    try {
      const updated = await loadTickets(config.reportsApiUrl);
      downloadCsv(updated.tickets);
    } catch (error) {
      showToast(error.message);
    }
  });
  document.querySelector("#print-tickets").addEventListener("click", () => window.print());
}

start().catch((error) => {
  console.error(error);
  showToast("The page couldn't finish loading. Refresh to try again.");
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Offline support could not be enabled.", error));
  });
}
