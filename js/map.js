export function initParkStatus() {
  document.querySelector("#park-map").hidden = true;
  document.querySelector("#map-fallback").hidden = false;
  document.querySelector("#zone-list").innerHTML = `
    <li class="zone-empty">
      <span class="zone-empty-icon" aria-hidden="true"><svg class="icon"><use href="#icon-map-pin"/></svg></span>
      <span>No verified lighting zones configured.</span>
    </li>`;
  document.querySelector("#lit-count").textContent = "0";
  document.querySelector("#zone-count").textContent = "0";
}
