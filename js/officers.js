const authView = document.querySelector("#auth-view");
const loginForm = document.querySelector("#login-form");
const setupForm = document.querySelector("#setup-form");
const dashboard = document.querySelector("#dashboard");
const reportDialog = document.querySelector("#report-dialog");
const toast = document.querySelector("#officer-toast");
const STATUSES = ["Reported", "Verified", "Assigned", "Fixed", "Resident Confirmed"];
let currentOfficer;
let allReports = [];
let currentReport;
let toastTimer;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function dateLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
  }).format(date);
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function setMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

function showAuth(setupRequired, unavailableMessage = "") {
  authView.hidden = false;
  dashboard.hidden = true;
  loginForm.hidden = setupRequired || Boolean(unavailableMessage);
  setupForm.hidden = !setupRequired || Boolean(unavailableMessage);
  const unavailable = document.querySelector("#auth-unavailable");
  unavailable.hidden = !unavailableMessage;
  if (unavailableMessage) setMessage(unavailable, unavailableMessage, true);
  document.querySelector("#auth-title").innerHTML = setupRequired
    ? "First, set<br>things up."
    : "Welcome<br>back.";
  document.querySelector(".auth-intro").textContent = setupRequired
    ? "Create the first administrator account with your one-time Cloudflare setup token."
    : "Sign in to review reports and keep the repair trail up to date.";
}

function showDashboard(officer) {
  currentOfficer = officer;
  authView.hidden = true;
  dashboard.hidden = false;
  document.querySelector("#user-name").textContent = officer.username;
  document.querySelector("#user-role").textContent = officer.role.toUpperCase();
  document.querySelector("#user-initial").textContent = officer.username.slice(0, 1).toUpperCase();
  document.querySelector("#officer-admin").hidden = officer.role !== "admin";
  refreshDashboard();
  if (officer.role === "admin") loadOfficers();
  window.setInterval(() => {
    if (!dashboard.hidden && !document.hidden) refreshDashboard();
  }, 30000);
}

function statusClass(status) {
  return status.toLowerCase().replaceAll(" ", "-");
}

function reportLocation(report, precision = 5) {
  if (report.latitude === null || report.latitude === undefined ||
      report.longitude === null || report.longitude === undefined) {
    return "Location not provided";
  }
  const latitude = Number(report.latitude);
  const longitude = Number(report.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return "Location not provided";
  return `${latitude.toFixed(precision)}, ${longitude.toFixed(precision)}`;
}

function renderReports() {
  const selectedStatus = document.querySelector("#status-filter").value;
  const reports = allReports.filter((report) => !selectedStatus || report.status === selectedStatus);
  const list = document.querySelector("#officer-report-list");
  const resolved = allReports.filter((report) => ["Fixed", "Resident Confirmed"].includes(report.status)).length;
  const progressing = allReports.filter((report) => ["Verified", "Assigned"].includes(report.status)).length;
  document.querySelector("#metric-open").textContent = String(allReports.length - resolved);
  document.querySelector("#metric-progress").textContent = String(progressing);
  document.querySelector("#metric-fixed").textContent = String(resolved);
  document.querySelector("#metric-total").textContent = String(allReports.length);

  if (!reports.length) {
    list.innerHTML = `<tr><td colspan="5" class="empty-state">${allReports.length ? "No reports match this filter." : "No reports have been submitted yet."}</td></tr>`;
    return;
  }
  list.innerHTML = reports.map((report) => {
    const location = reportLocation(report);
    return `<tr>
      <td><span class="officer-report-title">${escapeHtml(report.type)}</span><span class="officer-report-note">${escapeHtml(report.note || "No resident note")}</span></td>
      <td><span class="private-location">${escapeHtml(location)}</span></td>
      <td>${escapeHtml(dateLabel(report.createdAt))}</td>
      <td><span class="report-status-pill ${statusClass(report.status)}">${escapeHtml(report.status)}</span></td>
      <td><button class="view-report-button" type="button" data-report-id="${escapeHtml(report.id)}">Review</button></td>
    </tr>`;
  }).join("");
}

async function refreshDashboard() {
  const errorBox = document.querySelector("#dashboard-error");
  errorBox.hidden = true;
  try {
    const firstPage = await requestJson("./api/officer/reports?limit=100&offset=0", { headers: {} });
    allReports = firstPage.reports;
    for (let offset = firstPage.limit; offset < firstPage.total; offset += firstPage.limit) {
      const page = await requestJson(`./api/officer/reports?limit=${firstPage.limit}&offset=${offset}`, { headers: {} });
      allReports.push(...page.reports);
    }
    renderReports();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  }
}

async function loadOfficers() {
  const list = document.querySelector("#officer-list");
  try {
    const result = await requestJson("./api/auth/users", { headers: {} });
    list.innerHTML = result.officers.map((officer) => `
      <div class="officer-account">
        <span class="officer-chip ${officer.active ? "" : "inactive"}">${escapeHtml(officer.username)} · ${escapeHtml(officer.role)} · ${officer.active ? "active" : "disabled"}</span>
        <button class="account-toggle" type="button" data-officer-id="${escapeHtml(officer.id)}" data-active="${officer.active ? "true" : "false"}" ${officer.id === currentOfficer.id ? "disabled" : ""}>
          ${officer.active ? "Deactivate" : "Reactivate"}
        </button>
      </div>`).join("");
  } catch (error) {
    document.querySelector("#create-user-message").textContent = error.message;
  }
}

async function checkSession() {
  try {
    const result = await requestJson("./api/auth/me", { headers: {} });
    if (result.officer) {
      showDashboard(result.officer);
    } else {
      showAuth(result.setupRequired);
    }
  } catch (error) {
    showAuth(false, error.message);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('[type="submit"]');
  const message = document.querySelector("#login-message");
  button.disabled = true;
  setMessage(message, "");
  try {
    const formData = new FormData(loginForm);
    await requestJson("./api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: formData.get("username"),
        password: formData.get("password")
      })
    });
    loginForm.reset();
    await checkSession();
  } catch (error) {
    setMessage(message, error.message, true);
  } finally {
    button.disabled = false;
  }
});

setupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = setupForm.querySelector('[type="submit"]');
  const message = document.querySelector("#setup-message");
  button.disabled = true;
  setMessage(message, "");
  try {
    const formData = new FormData(setupForm);
    await requestJson("./api/auth/setup", {
      method: "POST",
      body: JSON.stringify({
        token: formData.get("token"),
        username: formData.get("username"),
        password: formData.get("password")
      })
    });
    setupForm.reset();
    await checkSession();
  } catch (error) {
    setMessage(message, error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await requestJson("./api/auth/logout", { method: "POST", body: "{}" });
    currentOfficer = null;
    showAuth(false);
    showToast("You have signed out.");
  } catch (error) {
    showToast(error.message);
  }
});

document.querySelector("#refresh-button").addEventListener("click", refreshDashboard);
document.querySelector("#status-filter").addEventListener("change", renderReports);
document.querySelector("#officer-report-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-report-id]");
  if (!button) return;
  currentReport = allReports.find((report) => report.id === button.dataset.reportId);
  if (!currentReport) return;
  reportDialog.showModal();
  showReportDetails(currentReport.id);
});

async function showReportDetails(id) {
  const list = document.querySelector("#dialog-events");
  list.innerHTML = "<li>Loading history…</li>";
  setMessage(document.querySelector("#dialog-message"), "");
  try {
    const result = await requestJson(`./api/officer/reports/${encodeURIComponent(id)}`, { headers: {} });
    const report = result.report;
    document.querySelector("#dialog-title").textContent = report.type;
    document.querySelector("#dialog-created").textContent = `Received ${dateLabel(report.createdAt)}`;
    const location = reportLocation(report, 6);
    document.querySelector("#dialog-location").textContent = location === "Location not provided"
      ? "No location was shared"
      : location;
    document.querySelector("#dialog-note").textContent = report.note || "No note provided.";
    document.querySelector("#dialog-status").value = report.status;
    list.innerHTML = result.events.length
      ? result.events.map((item) => {
        const description = item.event_type === "reported"
          ? "Report received"
          : `Status changed from ${escapeHtml(item.previous_status)} to ${escapeHtml(item.new_status)}`;
        const actor = item.officer_username ? ` · ${escapeHtml(item.officer_username)}` : "";
        return `<li>${description}${actor}<time>${escapeHtml(dateLabel(item.created_at))}</time></li>`;
      }).join("")
      : "<li>No activity recorded.</li>";
  } catch (error) {
    list.innerHTML = `<li>${escapeHtml(error.message)}</li>`;
  }
}

document.querySelector("#status-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentReport) return;
  const button = event.currentTarget.querySelector('[type="submit"]');
  const status = document.querySelector("#dialog-status").value;
  button.disabled = true;
  try {
    await requestJson(`./api/officer/reports/${encodeURIComponent(currentReport.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    reportDialog.close();
    showToast("Report status updated.");
    await refreshDashboard();
  } catch (error) {
    setMessage(document.querySelector("#dialog-message"), error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#create-user-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const message = document.querySelector("#create-user-message");
  button.disabled = true;
  setMessage(message, "");
  try {
    const data = new FormData(form);
    await requestJson("./api/auth/users", {
      method: "POST",
      body: JSON.stringify({
        username: data.get("username"),
        password: data.get("password"),
        role: data.get("role")
      })
    });
    form.reset();
    setMessage(message, "Officer account created. Share the temporary password securely.");
    await loadOfficers();
  } catch (error) {
    setMessage(message, error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#officer-list").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-officer-id]");
  if (!button) return;
  button.disabled = true;
  try {
    await requestJson(`./api/auth/users/${encodeURIComponent(button.dataset.officerId)}`, {
      method: "PATCH",
      body: JSON.stringify({ active: button.dataset.active !== "true" })
    });
    showToast(button.dataset.active === "true" ? "Officer account deactivated." : "Officer account reactivated.");
    await loadOfficers();
  } catch (error) {
    setMessage(document.querySelector("#create-user-message"), error.message, true);
    button.disabled = false;
  }
});

checkSession();
