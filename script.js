const root = document.documentElement;
const rail = document.querySelector(".worlds");
const worlds = [...document.querySelectorAll(".world")];
const tabs = [...document.querySelectorAll(".tab")];
const arrows = [...document.querySelectorAll(".arrow")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const contactSection = document.querySelector(".contact-section");
const pulseCooldown = 3000;
const slideDuration = 300;
const cardDuration = 280;

let current = -1;
let moving = false;
let slideFrame;
let lastPulse = -pulseCooldown;
let pulseWatch;

function indexOf(hash) {
  return worlds.findIndex((world) => `#${world.id}` === hash);
}

function setCurrent(index) {
  if (index === current) return;
  current = index;

  root.dataset.world = worlds[index].dataset.world;
  tabs.forEach((tab, i) => {
    if (i === index) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  arrows.forEach((arrow) => {
    const target = index + Number(arrow.dataset.step);
    arrow.disabled = target < 0 || target >= worlds.length;
  });
}

function stopSlide() {
  cancelAnimationFrame(slideFrame);
  moving = false;
  rail.classList.remove("sliding");
}

function slideTo(left) {
  const from = rail.scrollLeft;
  cancelAnimationFrame(slideFrame);

  if (reducedMotion.matches) {
    stopSlide();
    rail.scrollLeft = left;
    return;
  }

  moving = true;
  rail.classList.add("sliding");
  let start;

  function step(now) {
    start ??= now;
    const progress = Math.min((now - start) / slideDuration, 1);
    rail.scrollLeft = from + (left - from) * (1 - (1 - progress) ** 3);
    if (progress < 1) slideFrame = requestAnimationFrame(step);
    else stopSlide();
  }

  slideFrame = requestAnimationFrame(step);
}

function goTo(index) {
  if (index < 0 || index >= worlds.length) return;
  slideTo(index * rail.clientWidth);
  history.replaceState(null, "", `#${worlds[index].id}`);
  setCurrent(index);
  worlds[index].focus({ preventScroll: true });
}

function syncCurrent() {
  const index = Math.min(Math.round(rail.scrollLeft / rail.clientWidth), worlds.length - 1);
  if (index === current) return;
  history.replaceState(null, "", `#${worlds[index].id}`);
  setCurrent(index);
}

rail.addEventListener("scroll", () => {
  if (!moving) syncCurrent();
}, { passive: true });

rail.addEventListener("scrollend", () => {
  if (!moving) syncCurrent();
});

rail.addEventListener("touchstart", stopSlide, { passive: true });

document.querySelectorAll(".brand, .tab").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    goTo(indexOf(link.getAttribute("href")));
  });
});

document.querySelectorAll(".mobile-brand").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    goTo(0);
    worlds[0].scrollTo({ top: 0 });
  });
});

document.querySelector(".brand").addEventListener("click", () => {
  worlds[0].scrollTo({ top: 0 });
});

arrows.forEach((arrow) => {
  arrow.addEventListener("click", () => goTo(current + Number(arrow.dataset.step)));
});

document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (event.target.closest?.(".snap-track")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    goTo(current + (event.key === "ArrowLeft" ? -1 : 1));
  }
  if (["1", "2", "3"].includes(event.key)) goTo(Number(event.key) - 1);
  if (!/^[a-z]$/i.test(event.key)) return;

  const selector = `[data-key="${event.key.toLowerCase()}"]`;
  const target = worlds[current].querySelector(selector) ?? document.querySelector(selector);
  if (!target) return;
  if (target.getAttribute("href")?.startsWith("#")) goTo(worlds.indexOf(target.closest(".world")));
  target.click();
});

function pulseContact() {
  const now = performance.now();
  if (now - lastPulse < pulseCooldown) return;
  lastPulse = now;

  pulseWatch?.disconnect();
  pulseWatch = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    pulseWatch.disconnect();
    contactSection.classList.add("pulse");
  }, { threshold: 0.5 });
  pulseWatch.observe(contactSection);
}

document.querySelector('[data-key="t"]').addEventListener("click", (event) => {
  event.preventDefault();
  const world = contactSection.closest(".world");
  const top = contactSection.getBoundingClientRect().top - world.getBoundingClientRect().top;
  world.scrollTo({ top: world.scrollTop + top });
  pulseContact();
});

contactSection.addEventListener("animationend", () => {
  contactSection.classList.remove("pulse");
});

addEventListener("resize", () => {
  stopSlide();
  rail.scrollTo({ left: current * rail.clientWidth, behavior: "auto" });
});

new ResizeObserver(([entry]) => {
  const height = entry.borderBoxSize[0].blockSize;
  root.style.setProperty("--education-height", `${height}px`);
}).observe(document.querySelector(".education"), { box: "border-box" });

document.querySelectorAll("[data-since]").forEach((days) => {
  const elapsed = Date.now() - new Date(days.dataset.since).getTime();
  days.textContent = Math.floor(elapsed / 86400000).toLocaleString("en");
});

document.querySelectorAll(".snap").forEach((snap) => {
  const track = snap.querySelector(".snap-track");
  const count = snap.querySelector(".snap-count");
  const [prev, next] = snap.querySelectorAll(".snap-arrows button");
  const total = track.children.length;
  const pad = (n) => String(n).padStart(2, "0");

  function update() {
    const index = Math.round(track.scrollLeft / track.clientWidth);
    count.textContent = `${pad(index + 1)} / ${pad(total)}`;
    prev.disabled = index === 0;
    next.disabled = index >= total - 1;
  }

  let frame;

  function stop() {
    cancelAnimationFrame(frame);
    track.classList.remove("sliding");
  }

  function slide(dir) {
    const width = track.clientWidth;
    const from = track.scrollLeft;
    const index = Math.max(0, Math.min(Math.round(from / width) + dir, total - 1));
    const left = index * width;
    stop();

    if (reducedMotion.matches) {
      track.scrollLeft = left;
      return;
    }

    track.classList.add("sliding");
    let start;

    function step(now) {
      start ??= now;
      const progress = Math.min((now - start) / cardDuration, 1);
      track.scrollLeft = from + (left - from) * (1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(step);
      else stop();
    }

    frame = requestAnimationFrame(step);
  }

  [prev, next].forEach((button) => {
    button.addEventListener("click", () => slide(Number(button.dataset.dir)));
  });
  track.addEventListener("touchstart", stop, { passive: true });
  track.addEventListener("scroll", update, { passive: true });
  update();
});

const techBody = document.querySelector(".tech-body");
const techGrid = document.querySelector(".tech-grid");
const staticGrid = matchMedia("(hover: none), (prefers-reduced-motion: reduce)");
let gridFade;

function hideGrid() {
  techGrid.classList.remove("lit");
}

techBody.addEventListener("pointermove", (event) => {
  if (staticGrid.matches || event.pointerType !== "mouse") return;
  const box = techBody.getBoundingClientRect();
  techGrid.style.setProperty("--mx", `${event.clientX - box.left}px`);
  techGrid.style.setProperty("--my", `${event.clientY - box.top}px`);
  techGrid.classList.add("lit");
  clearTimeout(gridFade);
  gridFade = setTimeout(hideGrid, 1200);
});

techBody.addEventListener("pointerleave", hideGrid);

const start = Math.max(indexOf(location.hash), 0);
rail.scrollTo({ left: start * rail.clientWidth, behavior: "auto" });
setCurrent(start);
