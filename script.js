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
  if (event.target.closest?.(".snap-track, .pixel-nav, .prints-stage")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    goTo(current + (event.key === "ArrowLeft" ? -1 : 1));
  }
  if (["1", "2", "3"].includes(event.key)) goTo(Number(event.key) - 1);
  if (!/^[a-z]$/i.test(event.key)) return;

  const selector = `[data-key="${event.key.toLowerCase()}"]`;
  // Keys marked data-key-local only work inside their own world.
  const target = worlds[current].querySelector(selector) ?? document.querySelector(`${selector}:not([data-key-local])`);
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

// Artistic intro: Conway's Game of Life, seeded with the name drawn in 3x3 cells.
// It starts paused, runs only while on screen, and wraps at the edges.
(() => {
  const canvas = document.querySelector(".life-canvas");
  if (!canvas) return;
  const playButton = document.querySelector('[data-life="play"]');
  const resetButton = document.querySelector('[data-life="reset"]');
  const genLabel = document.querySelector(".life-gen");
  const context = canvas.getContext("2d");
  const glyphs = {
    o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
    r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
    i: ["..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."],
    l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
    3: ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
    5: ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  };
  const word = "oriol35";
  const scale = 3;
  const rows = 80;
  const stepsPerSecond = 12;
  let cols = 0;
  let cells;
  let next;
  let trail;
  let frame;
  let pixels;
  let palette;
  let generation = 0;
  let playing = false;
  let visible = true;
  let timer;

  // Colours as little-endian RGBA words, read once from the world's tokens.
  function colors() {
    const style = getComputedStyle(canvas);
    const word = (name) => {
      const n = parseInt(style.getPropertyValue(name).trim().slice(1), 16);
      return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
    };
    return { ground: word("--surface"), live: word("--rose"), trail: word("--tint") };
  }

  function seed() {
    cells = new Uint8Array(cols * rows);
    next = new Uint8Array(cols * rows);
    trail = new Uint8Array(cols * rows);
    const glyphWidth = 6 * scale;
    const left = Math.floor((cols - (word.length * glyphWidth - scale)) / 2);
    const top = Math.floor((rows - 7 * scale) / 2);
    [...word].forEach((letter, k) => {
      glyphs[letter].forEach((line, y) => {
        [...line].forEach((mark, x) => {
          if (mark !== "#") return;
          for (let a = 0; a < scale; a++) {
            for (let b = 0; b < scale; b++) {
              cells[(top + y * scale + a) * cols + left + k * glyphWidth + x * scale + b] = 1;
            }
          }
        });
      });
    });
    generation = 0;
  }

  // Next generation into the spare buffer, then swap: no allocation per step.
  function step() {
    for (let y = 0; y < rows; y++) {
      const up = ((y + rows - 1) % rows) * cols;
      const row = y * cols;
      const down = ((y + 1) % rows) * cols;
      for (let x = 0; x < cols; x++) {
        const left = (x + cols - 1) % cols;
        const right = (x + 1) % cols;
        const sum = cells[up + left] + cells[up + x] + cells[up + right]
          + cells[row + left] + cells[row + right]
          + cells[down + left] + cells[down + x] + cells[down + right];
        const i = row + x;
        next[i] = sum === 3 || (cells[i] && sum === 2) ? 1 : 0;
        if (cells[i]) trail[i] = 1;
      }
    }
    [cells, next] = [next, cells];
    generation++;
  }

  function draw() {
    palette ??= colors();
    for (let i = 0; i < cells.length; i++) {
      pixels[i] = cells[i] ? palette.live : trail[i] ? palette.trail : palette.ground;
    }
    context.putImageData(frame, 0, 0);
    genLabel.textContent = `gen ${String(generation).padStart(4, "0")}`;
  }

  function sync() {
    clearInterval(timer);
    if (playing && visible && root.dataset.world === "artistic") {
      timer = setInterval(() => {
        step();
        draw();
      }, 1000 / stepsPerSecond);
    }
  }

  function setPlaying(value) {
    playing = value;
    playButton.setAttribute("aria-pressed", String(playing));
    playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
    sync();
  }

  // One cell is 3 to 6 screen pixels, so the name always fits with some margin.
  function layout() {
    const width = canvas.parentElement.clientWidth;
    const cell = Math.min(6, Math.max(2, Math.floor(width / 130)));
    const nextCols = Math.ceil(width / cell);
    canvas.style.height = `${rows * cell}px`;
    if (nextCols === cols) return;
    cols = nextCols;
    canvas.width = cols;
    canvas.height = rows;
    frame = context.createImageData(cols, rows);
    pixels = new Uint32Array(frame.data.buffer);
    canvas.style.width = `${cols * cell}px`;
    setPlaying(false);
    seed();
    draw();
  }

  playButton.addEventListener("click", () => setPlaying(!playing));
  resetButton.addEventListener("click", () => {
    setPlaying(false);
    seed();
    draw();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);

  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    sync();
  });

  // Pause while another world is showing.
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-world"] });

  let resizeFrame;
  addEventListener("resize", () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(layout);
  });

  layout();
})();

// Artistic: Pixel art slideshow. The strip snaps to one piece per slide and can
// be swiped or scrolled sideways. The whole line under it is one target: a press
// anywhere picks the nearest piece and dragging scrubs, so nobody has to aim at a
// small square. Images are scaled by a whole number so their pixels stay square.
(() => {
  const section = document.querySelector(".pixel");
  if (!section) return;
  const strip = section.querySelector(".pixel-strip");
  const images = [...strip.querySelectorAll(".pixel-image")];
  const track = section.querySelector(".pixel-track");
  const marks = [...track.querySelectorAll(".pixel-mark")];
  const count = section.querySelector(".pixel-count");
  const name = section.querySelector(".pixel-name");
  const date = section.querySelector(".pixel-date");
  const note = section.querySelector(".pixel-note");
  const total = marks.length;
  const pad = (n) => String(n).padStart(2, "0");
  let index = -1;

  // Each piece gets its own whole-number scale from its width and height
  // attributes, so pieces of any size fit and nothing waits for an image to load.
  let fitWidth = 0;
  function fit() {
    // Only a change of width needs this: re-running it mid-swipe would snap
    // the strip back to the current piece.
    if (strip.clientWidth === fitWidth) return;
    fitWidth = strip.clientWidth;
    const room = strip.clientWidth - 8;
    images.forEach((image) => {
      const w = Number(image.getAttribute("width")) || 32;
      const h = Number(image.getAttribute("height")) || w;
      const scale = Math.max(1, Math.floor(room / Math.max(w, h)));
      image.style.width = `${w * scale}px`;
      image.style.height = `${h * scale}px`;
    });
    strip.scrollLeft = Math.max(index, 0) * strip.clientWidth;
  }

  // Each piece owns an equal slice of the line; its mark sits in the middle.
  // Squares shrink as slices get narrow, and turn into ticks below 14px.
  function placeMarks() {
    const slice = track.clientWidth / total;
    track.style.setProperty("--mark", slice >= 26 ? "14px" : "8px");
    track.classList.toggle("ticks", slice < 14);
    marks.forEach((mark, i) => {
      mark.style.left = `${((i + 0.5) / total) * 100}%`;
    });
  }

  // Update the line and the details; scroll the strip unless it moved itself.
  function show(next, fromStrip = false) {
    const target = Math.max(0, Math.min(total - 1, next));
    if (!fromStrip) strip.scrollLeft = target * strip.clientWidth;
    if (target === index) return;
    index = target;
    const mark = marks[index];
    marks.forEach((m) => m.removeAttribute("data-current"));
    mark.setAttribute("data-current", "");
    count.textContent = `${pad(index + 1)} / ${pad(total)}`;
    name.textContent = mark.dataset.title;
    date.textContent = mark.dataset.date;
    note.textContent = mark.dataset.note;
    note.scrollTop = 0;
    track.setAttribute("aria-valuenow", String(index + 1));
    track.setAttribute("aria-valuetext", `${mark.dataset.title}, ${mark.dataset.date}, ${index + 1} of ${total}`);
  }

  strip.addEventListener("scroll", () => {
    show(Math.round(strip.scrollLeft / strip.clientWidth), true);
  }, { passive: true });

  function pieceAt(clientX) {
    const box = track.getBoundingClientRect();
    return Math.max(0, Math.min(total - 1, Math.floor(((clientX - box.left) / box.width) * total)));
  }

  function hover(i) {
    marks.forEach((m, k) => m.toggleAttribute("data-hover", k === i));
  }

  let dragging = false;
  // A long press on touch screens would open a menu (or offer to save the
  // image) mid-glide, so touch presses get none. Mouse right-clicks still do.
  let touching = false;
  [track, strip].forEach((el) => {
    el.addEventListener("pointerdown", (event) => (touching = event.pointerType !== "mouse"));
    el.addEventListener("contextmenu", (event) => touching && event.preventDefault());
  });
  images.forEach((img) => (img.draggable = false));

  track.addEventListener("pointerdown", (event) => {
    dragging = true;
    track.setPointerCapture(event.pointerId);
    show(pieceAt(event.clientX));
  });
  track.addEventListener("pointermove", (event) => {
    if (dragging) show(pieceAt(event.clientX));
    if (event.pointerType === "mouse") hover(pieceAt(event.clientX));
  });
  track.addEventListener("pointerup", () => (dragging = false));
  track.addEventListener("pointercancel", () => (dragging = false));
  track.addEventListener("pointerleave", () => hover(-1));
  track.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (step) show(index + step);
    else if (event.key === "Home") show(0);
    else if (event.key === "End") show(total - 1);
    else return;
    event.preventDefault();
  });

  // The pieces are tiny (a few KB in all), but lazy loading would fetch each
  // only as it slides in, so it would flash in empty. They wait until the
  // section is near, then all load at once.
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    images.forEach((image) => (image.loading = "eager"));
    observer.disconnect();
  }, { rootMargin: "100% 100%" }).observe(section);
  // The counter, the slider range and its labels all follow the number of marks.
  track.setAttribute("aria-valuemax", String(total));
  show(0);

  new ResizeObserver(() => {
    fit();
    placeMarks();
  }).observe(section);
})();

// Artistic sections: a faint dithered value noise behind each section with a
// .dither layer.
document.querySelectorAll(".dither").forEach((layer) => {
  const section = layer.parentElement;
  // A faint dithered value noise behind the section. It is drawn once the
  // section is on screen, and again when its size changes, at most once a
  // frame and only while it is on screen. It fades out around anything marked
  // data-flat so text sits on a clean ground. It is drawn at one pixel per 3px
  // cell straight into a small canvas (about 0.3MB): no image to encode, so a
  // redraw takes a few milliseconds and keeps up with a resize.
  const world = section.closest(".world");
  const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const cell = 3;
  let canvas = null;
  let context = null;

  function drawDither() {
    const box = section.getBoundingClientRect();
    if (!box.width) return;
    const w = Math.ceil(box.width / cell);
    const h = Math.ceil(box.height / cell);
    if (!canvas) {
      canvas = document.createElement("canvas");
      layer.append(canvas);
    }
    // Shown at its own pixel size: until the next redraw an old drawing stays
    // crisp instead of being stretched to the new size.
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w * cell}px`;
      canvas.style.height = `${h * cell}px`;
      context = null;
    }
    context ??= canvas.getContext("2d");
    const image = context.createImageData(w, h);
    const out = new Uint32Array(image.data.buffer);
    const n = parseInt(getComputedStyle(section).getPropertyValue("--tint").trim().slice(1), 16);
    const ink = ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
    // Panels (data-panel) are painted solid and break into pixels over 8 cells
    // past their edges, so a box dissolves into the ground instead of a border.
    // data-panel="name" paints with the section's --name colour (headings use
    // --surface, a clean patch of the ground); a bare data-panel uses --panel-fill.
    // data-panel-inside breaks up within the box instead, so its outer edge
    // stays on the element's edge (keep 24px of padding clear). CSS can switch an element's
    // panel or fade off for a layout with --panel-off: 1 or --flat-off: 1, and
    // hidden elements are skipped.
    const colour = (name) => {
      const hex = getComputedStyle(section).getPropertyValue(`--${name}`).trim();
      const m = hex ? parseInt(hex.slice(1), 16) : 0;
      return ((255 << 24) | ((m & 255) << 16) | (m & 0xff00) | (m >> 16)) >>> 0;
    };
    const on = (el, off) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).getPropertyValue(off).trim() !== "1";
    };
    const panels = [...section.querySelectorAll("[data-panel]")].filter((el) => on(el, "--panel-off")).map((el) => {
      const r = el.getBoundingClientRect();
      // An inside panel is shrunk by its 8 cells, so the break-up ends at the
      // element's edge. Cells count by their centres, within half a cell.
      const inside = el.hasAttribute("data-panel-inside");
      const near = inside ? 8 - 0.5 : 0;
      const far = inside ? 8 + 0.5 : 0;
      return [(r.left - box.left) / cell + near, (r.top - box.top) / cell + near, (r.right - box.left) / cell - far, (r.bottom - box.top) / cell - far, colour(el.dataset.panel || "panel-fill")];
    });
    const flat = [...section.querySelectorAll("[data-flat]")].filter((el) => on(el, "--flat-off")).map((el) => {
      const r = el.getBoundingClientRect();
      return [(r.left - box.left - 12) / cell, (r.top - box.top - 12) / cell, (r.right - box.left + 12) / cell, (r.bottom - box.top + 12) / cell];
    });
    // One noise field for the whole world: each section samples it at its own
    // place on the page, so the pattern runs on through the gap between sections.
    const offset = Math.round((box.top - world.getBoundingClientRect().top + world.scrollTop) / cell);
    const hash = (ix, iy) => {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + 5;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const grid = 14;
    const smooth = (t) => t * t * (3 - 2 * t);
    const fadeTop = section.hasAttribute("data-fade-top");
    // Per-column noise terms are worked out once, and distances are compared
    // squared, with a square root only inside the 40-cell fade: this runs once
    // per section, but it should stay quick on slow phones too.
    const colX0 = new Int32Array(w);
    const colFx = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      colX0[x] = Math.floor(x / grid);
      colFx[x] = smooth(x / grid - colX0[x]);
    }
    const fadeSq = 40 * 40;
    for (let y = 0; y < h; y++) {
      const wy = y + offset;
      const y0 = Math.floor(wy / grid);
      const fy = smooth(wy / grid - y0);
      // A section marked data-fade-top (the one under the hero) fades the
      // pattern in over its first 48 cells, so the plain hero dithers into it.
      const fadeIn = fadeTop ? smooth(Math.min(1, y / 48)) : 1;
      const rowPanels = panels.filter(([, t, , b]) => y > t - 8 && y < b + 8);
      const rowFlat = flat.filter(([, t, , b]) => y > t - 40 && y < b + 40);
      const bayerRow = bayer[y % 4];
      const inkRow = bayer[wy % 4];
      for (let x = 0; x < w; x++) {
        let edge = Infinity;
        let paper = 0;
        for (const [l, t, r, b, c] of rowPanels) {
          const e = Math.max(l - x, x - r, t - y, y - b);
          if (e < edge) {
            edge = e;
            paper = c;
          }
        }
        if (edge <= 0 || (edge < 8 && bayerRow[x % 4] / 16 < 1 - edge / 8)) {
          out[y * w + x] = paper;
          continue;
        }
        let nearSq = fadeSq;
        for (const [l, t, r, b] of rowFlat) {
          const dx = Math.max(l - x, 0, x - r);
          const dy = Math.max(t - y, 0, y - b);
          nearSq = Math.min(nearSq, dx * dx + dy * dy);
        }
        if (nearSq < 1) continue;
        const x0 = colX0[x];
        const fx = colFx[x];
        const top = hash(x0, y0) * (1 - fx) + hash(x0 + 1, y0) * fx;
        const bottom = hash(x0, y0 + 1) * (1 - fx) + hash(x0 + 1, y0 + 1) * fx;
        const fade = nearSq < fadeSq ? Math.sqrt(nearSq) / 40 : 1;
        const density = (top * (1 - fy) + bottom * fy) * 0.6 * fade * fadeIn;
        if (inkRow[x % 4] / 16 < density) out[y * w + x] = ink;
      }
    }
    context.putImageData(image, 0, 0);
  }

  // Off-screen worlds can still count as intersecting, so check the real box
  // and the active world as well.
  function onScreen() {
    if (root.dataset.world !== world.dataset.world) return false;
    const box = section.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  }

  // Height counts too: a panel can move when the section only gets taller or
  // shorter (the pixel art viewer follows the screen's height). A section that
  // changes off screen is redrawn when it comes back into view.
  let drawnSize = "";
  function refreshGround() {
    const size = `${section.clientWidth}x${section.clientHeight}`;
    if (size === drawnSize || !onScreen()) return;
    drawnSize = size;
    drawDither();
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      refreshGround();
    });
  }
  new IntersectionObserver(schedule).observe(section);
  rail.addEventListener("scroll", schedule, { passive: true });
  world.addEventListener("scroll", schedule, { passive: true });
  new ResizeObserver(schedule).observe(section);
  // An inside panel is lined up with something (the pixel art rectangle with
  // the picture), and it can move without the section changing size, so a
  // change to one redraws the ground.
  const lined = new ResizeObserver(() => {
    drawnSize = "";
    schedule();
  });
  section.querySelectorAll("[data-panel-inside]").forEach((el) => lined.observe(el));
});

// Artistic: Games I enjoyed playing. Entries can be added in any order: the list
// sorts itself A to Z (ignoring a leading "The"), counts itself, and cuts its last
// visible row in half so it is clear that it scrolls.
(() => {
  const list = document.querySelector(".games-list");
  if (!list) return;
  const count = document.querySelector(".games-count");
  const key = (item) => item.querySelector(".game-title").firstChild.textContent.trim().replace(/^the\s+/i, "");
  const items = [...list.querySelectorAll(".game")].sort((a, b) => key(a).localeCompare(key(b), "en", { sensitivity: "base" }));
  items.forEach((item) => list.append(item));
  count.textContent = `${String(items.length).padStart(2, "0")} games · A–Z`;

  function cut() {
    const phone = matchMedia("(max-width: 760px)").matches;
    const rows = phone ? 2 : 4;
    // One size for the whole list (the shortest row's text height, in steps of
    // 16px) keeps the text in one straight column.
    list.style.removeProperty("--icon-size");
    if (phone) {
      const text = Math.min(...items.map((item) => item.querySelector(".game-head").offsetHeight + 10 + item.querySelector(".game-quote").offsetHeight));
      list.style.setProperty("--icon-size", `${Math.max(32, Math.floor(text / 16) * 16)}px`);
    }
    list.style.maxHeight = "";
    if (items.length <= rows) return;
    const last = items[rows];
    list.style.maxHeight = `${last.offsetTop - list.offsetTop + last.offsetHeight / 2}px`;
  }

  new ResizeObserver(cut).observe(list.parentElement);
})();

// Artistic: 3D prints. Each model shows as a still poster until the visitor
// points at, focuses or presses the viewer; only then is its mesh downloaded and
// drawn with WebGL. It redraws only while being turned: nothing spins by itself.
(() => {
  const section = document.querySelector(".prints");
  if (!section) return;
  const stage = section.querySelector(".prints-stage");
  const posterSource = stage.querySelector(".prints-poster source");
  const posterImage = stage.querySelector(".prints-poster img");
  // The version tag on the still images in index.html; raise it there when the
  // stills are re-rendered, so no browser keeps showing an old copy.
  const version = new URL(posterImage.src).searchParams.get("v") || "1";
  const cells = [...stage.querySelectorAll(".prints-ring span")];
  const tiles = [...section.querySelectorAll(".prints-tile")];
  const count = section.querySelector(".prints-count");
  const name = section.querySelector(".prints-name");
  const date = section.querySelector(".prints-date");
  const polygons = section.querySelector(".prints-polygons");
  const note = section.querySelector(".prints-note");
  // Up to 1110px the viewer is the small one (118 cells), as in index.html.
  const phone = matchMedia("(max-width: 1110px)");
  const ground = getComputedStyle(section).getPropertyValue("--panel").trim();

  // The renderer lives in its own file, fetched with the first model, so the
  // page itself carries none of the WebGL code until someone wants it.
  let library = null;
  const loadLibrary = () =>
    (library ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "assets/prints/render.js";
      script.onload = () => resolve(window.printsRender);
      script.onerror = () => {
        library = null;
        script.remove();
        reject(new Error("render.js"));
      };
      document.head.append(script);
    }));

  const world = section.closest(".world");
  const meshes = new Map(); // model -> "loading" | "ready"
  let canvas = null;
  let view = null;
  let noWebGL = false;
  let session = 0; // bumped on every reset, so a late download is dropped
  let current = 0;
  let yaw = 0;
  let pitch = 0;
  let frame = 0;

  const model = () => tiles[current].dataset.model;
  const ramp = () => tiles[current].dataset.ramp.split(",");
  const size = () => (phone.matches ? 118 : 186);

  function draw() {
    if (frame || !view) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      view.draw(model(), ramp(), yaw, pitch);
    });
  }

  function setState() {
    const state = meshes.get(model());
    stage.dataset.state = state === "ready" ? "ready" : state === "loading" ? "loading" : "idle";
    if (canvas) canvas.hidden = state !== "ready";
    const title = tiles[current].dataset.title;
    stage.setAttribute("aria-label", state === "ready" ? `${title}, 3D model. Drag or use the arrow keys to turn it, Home to reset.` : state === "loading" ? `${title}, 3D model, loading.` : `${title}, 3D model. Press to load it, then drag or use the arrow keys to turn it.`);
    stage.setAttribute("aria-busy", String(state === "loading"));
    if (state === "ready") draw();
  }

  function ring(progress) {
    const order = [0, 1, 2, 5, 8, 7, 6, 3];
    const done = Math.floor(progress * 8);
    order.forEach((cell, k) => {
      cells[cell].dataset.s = k < done ? "done" : k === done ? "next" : "wait";
    });
  }

  function show(next) {
    current = next;
    const tile = tiles[current];
    tiles.forEach((t, k) => t.setAttribute("aria-pressed", String(k === current)));
    [yaw, pitch] = tile.dataset.view.split(" ").map(Number);
    const key = tile.dataset.model;
    posterSource.srcset = `assets/prints/${key}-118.png?v=${version}`;
    posterImage.src = `assets/prints/${key}-186.png?v=${version}`;
    const colours = tile.dataset.ramp.split(",");
    ["--c1", "--c2", "--c3"].forEach((v, k) => stage.style.setProperty(v, colours[k + 1]));
    count.textContent = `${String(current + 1).padStart(2, "0")} / ${String(tiles.length).padStart(2, "0")}`;
    name.textContent = tile.dataset.title;
    date.textContent = tile.dataset.date;
    polygons.textContent = `· ${Number(tile.dataset.polygons).toLocaleString("en")} polygons`;
    note.textContent = tile.dataset.note;
    note.scrollTop = 0;
    setState();
  }

  async function load() {
    const key = model();
    if (noWebGL || meshes.has(key)) return;
    const ticket = session;
    meshes.set(key, "loading");
    ring(0);
    setState();
    let lib;
    try {
      lib = await loadLibrary();
    } catch {
      meshes.delete(key);
      setState();
      return;
    }
    if (ticket !== session) return;
    if (!view) {
      canvas = document.createElement("canvas");
      canvas.className = "prints-canvas";
      canvas.width = canvas.height = size();
      canvas.hidden = true;
      canvas.setAttribute("aria-hidden", "true");
      view = lib.renderer(canvas, ground);
      if (!view) {
        // No WebGL2: keep the poster, and stop offering to turn it.
        noWebGL = true;
        canvas = null;
        meshes.delete(key);
        stage.querySelector(".prints-orbit").remove();
        setState();
        return;
      }
      stage.prepend(canvas);
    }
    try {
      const response = await fetch(`assets/prints/${key}.bin`);
      if (!response.ok) throw new Error(response.status);
      const total = Number(response.headers.get("content-length")) || 0;
      const reader = response.body.getReader();
      const parts = [];
      let received = 0;
      let step = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (ticket !== session) return reader.cancel();
        if (done) break;
        parts.push(value);
        received += value.length;
        // Without a known size, the ring just walks round.
        ring(total ? received / total : (step++ % 8) / 8);
      }
      const bytes = new Uint8Array(received);
      let offset = 0;
      for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
      }
      view.add(key, lib.unpack(bytes.buffer));
      meshes.set(key, "ready");
    } catch {
      if (ticket !== session) return;
      meshes.delete(key);
    }
    setState();
  }

  // Once the viewer is off screen (scrolled away, another world, or a hidden
  // tab), drop the canvas, the meshes and the WebGL context, and show the still
  // image again at the starting view. Coming back loads the model again, which
  // the browser usually serves from its cache.
  function reset() {
    if (!view && !meshes.size) return;
    session++;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    view?.release();
    canvas?.remove();
    view = null;
    canvas = null;
    meshes.clear();
    release();
    [yaw, pitch] = tiles[current].dataset.view.split(" ").map(Number);
    setState();
  }

  // Off-screen worlds can still count as intersecting, so check the real box
  // and the active world as well.
  function checkSeen() {
    const box = stage.getBoundingClientRect();
    const seen = !document.hidden && root.dataset.world === world.dataset.world && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
    if (!seen) reset();
  }
  new IntersectionObserver(checkSeen).observe(stage);
  // Only does work while a model is loaded or loading.
  const checkIfLive = () => (view || meshes.size) && checkSeen();
  world.addEventListener("scroll", checkIfLive, { passive: true });
  rail.addEventListener("scroll", checkIfLive, { passive: true });
  new MutationObserver(checkSeen).observe(root, { attributes: true, attributeFilter: ["data-world"] });
  document.addEventListener("visibilitychange", checkSeen);

  let drag = null;
  stage.addEventListener("pointerenter", load);
  stage.addEventListener("focus", load);
  stage.addEventListener("pointerdown", (event) => {
    load();
    if (meshes.get(model()) !== "ready") return;
    drag = [event.clientX, event.clientY];
    stage.setPointerCapture(event.pointerId);
    stage.dataset.grab = "";
  });
  stage.addEventListener("pointermove", (event) => {
    if (!drag) return;
    yaw += (event.clientX - drag[0]) * 0.01;
    pitch = Math.max(-1.3, Math.min(1.3, pitch + (event.clientY - drag[1]) * 0.01));
    drag = [event.clientX, event.clientY];
    draw();
  });
  const release = () => {
    drag = null;
    delete stage.dataset.grab;
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  stage.addEventListener("keydown", (event) => {
    load();
    if (meshes.get(model()) !== "ready") return;
    const turns = { ArrowLeft: [-0.26, 0], ArrowRight: [0.26, 0], ArrowUp: [0, -0.26], ArrowDown: [0, 0.26] };
    if (turns[event.key]) {
      event.preventDefault();
      yaw += turns[event.key][0];
      pitch = Math.max(-1.3, Math.min(1.3, pitch + turns[event.key][1]));
      draw();
    } else if (event.key === "Home") {
      event.preventDefault();
      [yaw, pitch] = tiles[current].dataset.view.split(" ").map(Number);
      draw();
    }
  });

  tiles.forEach((tile, k) => tile.addEventListener("click", () => k !== current && show(k)));

  // The small and large viewers draw at different sizes, each matching its poster.
  phone.addEventListener("change", () => {
    if (!canvas) return;
    canvas.width = canvas.height = size();
    draw();
  });

  show(0);
})();
