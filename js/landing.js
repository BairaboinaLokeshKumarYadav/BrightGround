function initSceneToggle() {
  const toggle = document.querySelector("#scene-toggle");
  const scene = document.querySelector(".hero-art");
  const label = document.querySelector("#scene-toggle-label");
  if (!toggle || !scene || !label) return;

  toggle.addEventListener("click", () => {
    const lightsOn = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(lightsOn));
    toggle.setAttribute("aria-label", `Turn park lights ${lightsOn ? "off" : "on"}`);
    label.textContent = `Park lights ${lightsOn ? "on" : "off"}`;
    scene.classList.toggle("is-lit", lightsOn);
  });
}

function initScrollReveal() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || !("IntersectionObserver" in window)) return;

  const revealItems = document.querySelectorAll([
    ".hero-copy > *",
    ".hero-art > *",
    ".status-strip > *",
    ".section > .section-heading",
    ".report-intro > *",
    ".report-form",
    ".map-layout",
    ".tracker-summary > *",
    ".table-wrap",
    ".community-copy > *",
    ".community-side > *",
    ".solar-readiness",
    ".sdg-card",
    ".milestone-row > *"
  ].join(","));

  if (!revealItems.length) return;
  document.documentElement.classList.add("motion-ready");

  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-visible");
      currentObserver.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });

  revealItems.forEach((element, index) => {
    element.dataset.reveal = "";
    element.style.setProperty("--reveal-delay", `${Math.min(index % 5, 4) * 65}ms`);
    observer.observe(element);
  });
}

export function initLanding() {
  initSceneToggle();
  initScrollReveal();
}
