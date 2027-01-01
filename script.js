const root = document.documentElement;
const switcher = document.querySelector(".switcher");
const rail = document.querySelector(".worlds");
const worlds = [...document.querySelectorAll(".world")];
const tabs = [...document.querySelectorAll(".tab")];
const arrows = [...document.querySelectorAll(".arrow")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const contactSection = document.querySelector(".contact-section");
const pulseCooldown = 3000;
const slideDuration = 300;
const cardDuration = 280;
// Safari has no requestIdleCallback.
const idle = window.requestIdleCallback?.bind(window) ?? ((run) => setTimeout(run, 200));

// The world on screen paints first. The other two are left out of that first
// paint (see .starting in the stylesheet) and what they need is queued here,
// then run one piece per frame, so a slow phone shows the page sooner and stays
// responsive. Opening another world before that is done runs only what that world
// shows first; the rest waits for the slide to end.
const queue = [];
// Pass a world's name for a piece that world needs as soon as it is opened.
const later = (run, first) => queue.push({ run, first });

// True while the page slides from one world to another, by tab or by finger.
// Nothing heavy should run then: it would make the slide stutter.
let lastSlide = -Infinity;
const sliding = () => moving || performance.now() - lastSlide < 150;

// Runs something slow once the fonts are in, the page is idle and nothing slides.
function whenQuiet(run) {
  document.fonts.ready.then(function attempt() {
    if (sliding()) setTimeout(attempt, 100);
    else idle(() => (sliding() ? attempt() : run()));
  });
}

// First in the queue: lay out the hidden worlds, one per frame.
worlds.slice(1).forEach((world) => later(() => (world.style.contentVisibility = "visible")));

function finishStart() {
  root.classList.remove("starting");
  while (queue.length) queue.shift().run();
}

// What a world needs on screen before the slide to it starts.
function prepare(world) {
  world.style.contentVisibility = "visible";
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].first === world.dataset.world) queue.splice(i, 1)[0].run();
  }
}

function continueStart() {
  requestAnimationFrame(() => setTimeout(() => {
    if (!queue.length) return root.classList.remove("starting");
    if (!sliding()) queue.shift().run();
    continueStart();
  }));
}

// 26837 -> "26,837", without loading the browser's whole number formatter.
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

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
  switcher.dataset.world = worlds[index].dataset.world;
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
  prepare(worlds[index]);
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
  // A jump straight to a world (a link, a resize) lands on it at once: no slide.
  if (Math.abs(rail.scrollLeft - current * rail.clientWidth) > 1) lastSlide = performance.now();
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

// These controls use the arrow keys themselves, but only when reached with Tab.
// After a click or a drag the focus goes back to the world, so the arrows keep
// moving between worlds.
const arrowControls = ".snap-track, .pixel-nav, .prints-stage, .reading-shelves";

document.addEventListener("pointerup", (event) => {
  if (event.pointerType !== "mouse") return;
  const world = document.activeElement?.closest(arrowControls)?.closest(".world");
  world?.focus({ preventScroll: true });
});

document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    if (event.target.closest?.(arrowControls)) return;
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

document.querySelectorAll("[data-since]").forEach((days) => {
  const elapsed = Date.now() - new Date(days.dataset.since).getTime();
  days.textContent = thousands(Math.floor(elapsed / 86400000));
});

document.querySelectorAll(".snap").forEach((snap) => later(() => {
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
}));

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
// It starts paused, runs only while on screen, and wraps at the edges. On
// desktop a click drops an R-pentomino to wake the board up.
later(() => {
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

  // On desktop, a click drops an R-pentomino centred where you click (wrapping
  // at the edges like the board). It is only five cells, but it runs for over a
  // thousand generations on its own, spreading in a messy, organic way before it
  // settles. The rules stay Conway's. Each click turns or flips it at random, so
  // no two blooms look the same.
  const mouse = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 761px)");
  const rPentomino = [[0, -1], [1, -1], [-1, 0], [0, 0], [0, 1]];
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !mouse.matches) return;
    const box = canvas.getBoundingClientRect();
    const cx = Math.floor(((event.clientX - box.left) / box.width) * cols);
    const cy = Math.floor(((event.clientY - box.top) / box.height) * rows);
    const turns = Math.floor(Math.random() * 4);
    const flip = Math.random() < 0.5 ? -1 : 1;
    for (let [dx, dy] of rPentomino) {
      dx *= flip;
      for (let k = 0; k < turns; k++) [dx, dy] = [-dy, dx];
      cells[((cy + dy + rows) % rows) * cols + ((cx + dx + cols) % cols)] = 1;
    }
    draw();
  });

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
}, "artistic");

// Notes can carry a little markup, written straight into their data-note:
// **bold** and [text](https://link). Links open in a new tab, and a link that
// is part of a longer word (as in "[rogue-like](…)-ish") keeps the whole word
// on one line. Everything else stays plain text, so a note can never inject
// HTML.
function richText(text) {
  const nodes = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    if (match[1] != null) {
      const strong = document.createElement("strong");
      strong.textContent = match[1];
      nodes.push(strong);
    } else if (/^https?:\/\//.test(match[3])) {
      const a = document.createElement("a");
      a.href = match[3];
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = match[2];
      nodes.push(a);
    } else {
      nodes.push(match[2]);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  // Glue a link to the letters touching it on either side.
  for (let i = 0; i < nodes.length; i++) {
    if (!(nodes[i] instanceof HTMLAnchorElement)) continue;
    const before = typeof nodes[i - 1] === "string" ? nodes[i - 1].match(/\S+$/)?.[0] ?? "" : "";
    const after = typeof nodes[i + 1] === "string" ? nodes[i + 1].match(/^\S+/)?.[0] ?? "" : "";
    // Punctuation never splits from its word anyway: only letters and digits
    // (the "-ish" in "rogue-like-ish") need gluing.
    if (!/[\p{L}\p{N}]/u.test(before + after)) continue;
    const word = document.createElement("span");
    word.className = "nowrap";
    word.append(before, nodes[i], after);
    if (before) nodes[i - 1] = nodes[i - 1].slice(0, -before.length);
    if (after) nodes[i + 1] = nodes[i + 1].slice(after.length);
    nodes[i] = word;
  }
  return nodes.filter((n) => n !== "");
}

// The section intros on the Artistic page take the same markup as the notes.
later(() => document.querySelectorAll(".pixel-lead, .games-lead, .prints-lead, .reading-lead").forEach((lead) => lead.replaceChildren(...richText(lead.textContent))));

// Artistic: Pixel art slideshow. The strip snaps to one piece per slide and can
// be swiped or scrolled sideways. The whole line under it is one target: a press
// anywhere picks the nearest piece and dragging scrubs, so nobody has to aim at a
// small square. Every piece is scaled to fill the frame, whatever its size.
later(() => {
  const section = document.querySelector(".pixel");
  if (!section) return;
  const strip = section.querySelector(".pixel-strip");
  const images = [...strip.querySelectorAll(".pixel-image")];
  const track = section.querySelector(".pixel-track");
  const marks = [...track.querySelectorAll(".pixel-mark")];
  const count = section.querySelector(".pixel-count");
  const name = section.querySelector(".pixel-name");
  const date = section.querySelector(".pixel-date");
  const size = section.querySelector(".pixel-size");
  const note = section.querySelector(".pixel-note");
  const total = marks.length;
  const pad = (n) => String(n).padStart(2, "0");
  let index = -1;

  // Every piece fills the frame the same way, whatever its size, from its
  // width and height attributes, so nothing waits for an image to load. A
  // whole-number scale would leave a wider margin around some sizes (a 64px
  // piece in a 552px frame would stop at 8x, 512px); at these sizes a pixel is
  // several screen pixels wide, so the slightly uneven blocks do not show.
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
      const scale = room / Math.max(w, h);
      image.style.width = `${Math.round(w * scale)}px`;
      image.style.height = `${Math.round(h * scale)}px`;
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
    years.forEach(([label, mark]) => (label.style.left = mark.style.left));
  }

  // The year of the first and the last piece, under their marks, so the line
  // reads as a timeline (one label when they share a year).
  const yearOf = (mark) => (mark.dataset.date ?? "").match(/\d{4}/)?.[0] ?? "";
  const ends = [marks[0], marks[total - 1]];
  const years = ends
    .filter((mark, k) => yearOf(mark) && (k === 0 || yearOf(mark) !== yearOf(ends[0])))
    .map((mark) => {
      const label = document.createElement("span");
      label.className = "pixel-year";
      label.setAttribute("aria-hidden", "true");
      label.textContent = yearOf(mark);
      track.append(label);
      return [label, mark];
    });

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
    const image = images[index];
    size.textContent = `· ${image.getAttribute("width")} × ${image.getAttribute("height")} px`;
    note.replaceChildren(...richText(mark.dataset.note ?? ""));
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
});

// Artistic sections: a faint dithered value noise behind each section with a
// .dither layer.
document.querySelectorAll(".dither").forEach((layer) => later(() => {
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
    // The noise only has a value per 14-cell corner, so the corners above and
    // below are worked out once per band of rows, not once per pixel.
    const corners = Math.floor((w - 1) / grid) + 2;
    const cornerRow = (iy) => Float64Array.from({ length: corners }, (_, ix) => hash(ix, iy));
    let band = null;
    let above;
    let below;
    for (let y = 0; y < h; y++) {
      const wy = y + offset;
      const y0 = Math.floor(wy / grid);
      if (y0 !== band) {
        band = y0;
        above = cornerRow(y0);
        below = cornerRow(y0 + 1);
      }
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
        const top = above[x0] * (1 - fx) + above[x0 + 1] * fx;
        const bottom = below[x0] * (1 - fx) + below[x0 + 1] * fx;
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
  // shorter (the pixel art viewer follows the screen's height).
  let drawnSize = "";
  const sizeNow = () => `${section.clientWidth}x${section.clientHeight}`;
  function refreshGround() {
    const size = sizeNow();
    if (size === drawnSize) return;
    drawnSize = size;
    drawDither();
  }

  // Drawing as the world slides in would make the slide stutter. So a section
  // off screen is drawn ahead, once its size settles and the page is quiet: the
  // first time, and again when something (a late font, say) moves its layout.
  let aheadTimer;
  function drawAhead() {
    clearTimeout(aheadTimer);
    aheadTimer = setTimeout(() => whenQuiet(refreshGround), 100);
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (sizeNow() === drawnSize) return;
      if (onScreen() && !sliding()) refreshGround();
      else drawAhead();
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
}));

// Artistic: Games I enjoyed playing. Entries can be added in any order: the list
// sorts itself A to Z (ignoring a leading "The") and counts itself. With a mouse it
// scrolls in a box that cuts its fourth row in half, so it is clear that it
// scrolls. On phones and touch screens a box like that would catch every swipe, so
// the list is part of the page there, and a long one folds behind a button.
later(() => {
  const list = document.querySelector(".games-list");
  if (!list) return;
  const count = document.querySelector(".games-count");
  // Quotes use the same **bold** and [text](link) markup as the pixel art notes.
  list.querySelectorAll(".game-quote").forEach((quote) => quote.replaceChildren(...richText(quote.textContent)));
  const key = (item) => item.querySelector(".game-title").firstChild.textContent.trim().replace(/^the\s+/i, "");
  const items = [...list.querySelectorAll(".game")].sort((a, b) => key(a).localeCompare(key(b), "en", { sensitivity: "base" }));
  items.forEach((item) => list.append(item));
  count.textContent = `${String(items.length).padStart(2, "0")} games · A–Z`;

  // Same query as the open list in the stylesheet.
  const open = matchMedia("(max-width: 760px), (hover: none) and (pointer: coarse)");
  // Three games show at once in the box, and half of the fourth.
  const rows = 3;
  const folded = 5;

  function cut() {
    list.style.maxHeight = "";
    if (open.matches || items.length <= rows) return;
    const last = items[rows];
    list.style.maxHeight = `${last.offsetTop - list.offsetTop + last.offsetHeight / 2}px`;
  }

  if (items.length > folded) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "games-more";
    more.textContent = `Show all ${items.length} games ↓`;
    more.addEventListener("click", () => {
      list.classList.remove("folded");
      more.remove();
      items[folded].querySelector(".game-title").focus({ preventScroll: true });
    });
    list.classList.add("folded");
    list.after(more);
  }

  open.addEventListener("change", cut);
  new ResizeObserver(cut).observe(list.parentElement);
});

// Artistic: 3D prints. Each model shows as a still poster until the visitor
// points at, focuses or presses the viewer; only then is its mesh downloaded and
// drawn with WebGL. It redraws only while being turned: nothing spins by itself.
later(() => {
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
    polygons.textContent = `· ${thousands(Number(tile.dataset.polygons))} polygons`;
    note.replaceChildren(...richText(tile.dataset.note ?? ""));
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
});

// Artistic: Reading. The ground (a slow dither in from the peach above, and
// quiet pixel ivy with roses on both sides) is drawn into a canvas once the
// section is first on screen, and redrawn only when its size changes.
// Leaves drift and the snail crawls only while the section is on screen.
later(() => {
  const section = document.querySelector(".reading");
  if (!section) return;
  const world = section.closest(".world");
  const ground = section.querySelector(".reading-ground");
  const leavesCanvas = section.querySelector(".reading-leaves");
  const shelves = section.querySelector(".reading-shelves");
  const books = [...shelves.querySelectorAll(".book")];
  // Each book's line in the HTML holds only its own facts. The first book is
  // the one being read when it has data-page and data-pages: it gets the
  // ribbon and the progress bar. Every other book counts as read, so starting
  // a new book is just putting its line first. Titles on the spines and the
  // labels are made here too.
  const isCurrent = (k) => k === 0 && books[0].dataset.page != null && books[0].dataset.pages != null;
  books.forEach((b, k) => {
    const { title, author } = b.dataset;
    if (!b.querySelector(".book-title")) {
      const spine = document.createElement("span");
      spine.className = "book-title";
      spine.textContent = title;
      b.prepend(spine);
    }
    b.querySelector(".book-ribbon")?.remove();
    if (isCurrent(k)) {
      const ribbon = document.createElement("span");
      ribbon.className = "book-ribbon";
      ribbon.setAttribute("aria-hidden", "true");
      b.append(ribbon);
    }
    b.setAttribute("aria-label", `${title} by ${author}${isCurrent(k) ? ", reading now" : ""}`);
  });
  const cover = section.querySelector(".reading-cover");
  const track = section.querySelector(".reading-snail-track");
  const snail = track.querySelector(".reading-snail");
  const bubble = snail.querySelector(".snail-bubble");
  const line = snail.querySelector(".snail-line");
  const typed = snail.querySelector(".snail-typed");
  const status = track.querySelector(".snail-status");
  const phone = matchMedia("(max-width: 760px)");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const cell = 3;

  // The book card.
  let current = 0;
  const card = section.querySelector(".reading-card");
  // Writes book k into a card (the live one, or the measuring copy below).
  function fill(root, k) {
    const book = books[k].dataset;
    const reading = isCurrent(k);
    const $ = (selector) => root.querySelector(selector);
    $(".reading-tag").textContent = `${reading ? "Reading now" : "Read"} · ${String(k + 1).padStart(2, "0")} / ${String(books.length).padStart(2, "0")}`;
    $(".reading-name").textContent = book.title;
    // The author links to their Wikipedia page when the book has one.
    const author = $(".reading-author");
    if (book.authorLink) {
      const a = document.createElement("a");
      a.href = book.authorLink;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = book.author;
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "\u00a0↗";
      a.append(arrow);
      author.replaceChildren(a);
    } else {
      author.textContent = book.author;
    }
    $(".reading-progress").hidden = !reading;
    if (reading) {
      const meter = $(".reading-bar");
      meter.setAttribute("aria-valuemax", book.pages);
      meter.setAttribute("aria-valuenow", book.page);
      meter.setAttribute("aria-valuetext", `Page ${book.page} of ${book.pages}`);
      const percent = Math.round((book.page / book.pages) * 100);
      meter.firstElementChild.style.width = `${percent}%`;
      $(".reading-pages").textContent = `${book.page} / ${book.pages} · ${percent}%`;
    }
    // A book without a note shows no empty line for it.
    $(".reading-note").replaceChildren(...richText(book.note ?? ""));
    $(".reading-note").hidden = !book.note;
    $(".reading-link").href = book.link;
  }
  function show(next, focus) {
    current = next;
    books.forEach((b, k) => {
      b.setAttribute("aria-pressed", String(k === current));
      b.tabIndex = k === current ? 0 : -1;
    });
    if (focus) books[current].focus();
    cover.src = books[current].dataset.cover;
    fill(card, current);
  }
  // Books differ in what the card shows (only the current one has a progress
  // bar, and titles and notes wrap to different lengths), so the card keeps
  // the height of its tallest book: picking another never moves the shelf.
  // Each book is measured in a hidden copy at the card's width (the full room
  // inside the panel); again when that room changes and once the fonts are in.
  const panel = card.parentElement;
  const inner = panel.parentElement;
  let fitRoom = 0;
  function fitCard() {
    const style = getComputedStyle(panel);
    const room = inner.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (room <= 0 || room === fitRoom) return;
    fitRoom = room;
    const copy = card.cloneNode(true);
    copy.removeAttribute("aria-live");
    copy.setAttribute("aria-hidden", "true");
    copy.querySelector(".reading-cover").removeAttribute("src");
    copy.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;width:${room}px;min-height:0`;
    panel.append(copy);
    let tallest = 0;
    books.forEach((b, k) => {
      fill(copy, k);
      tallest = Math.max(tallest, copy.getBoundingClientRect().height);
    });
    copy.remove();
    card.style.minHeight = `${Math.ceil(tallest)}px`;
  }
  new ResizeObserver(fitCard).observe(inner);
  document.fonts?.ready.then(() => {
    fitRoom = 0;
    fitCard();
  });
  // With a long shelf the card can be scrolled out of sight, so a picked book
  // brings the card back into view (the arrow keys stay on the shelf).
  books.forEach((b, k) =>
    b.addEventListener("click", () => {
      show(k);
      if (card.getBoundingClientRect().top < world.getBoundingClientRect().top) {
        card.scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" });
      }
    }),
  );
  shelves.addEventListener("keydown", (event) => {
    if (!event.target.classList.contains("book")) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const to = event.key === "Home" ? 0 : event.key === "End" ? books.length - 1 : step ? Math.max(0, Math.min(books.length - 1, current + step)) : null;
    if (to == null) return;
    event.preventDefault();
    show(to, true);
  });

  // The snail walks the free end of the last shelf. With room for fewer than six
  // more books (two of the wide ones on phones) there is too little space to
  // walk, so it stays away.
  function placeTrack() {
    const columns = Math.max(1, Math.floor((shelves.clientWidth + 4) / (books[0].offsetWidth + 4)));
    const used = books.length % columns;
    const free = columns - used;
    // A full last shelf leaves no room either: the snail never gets a shelf of its own.
    track.hidden = used === 0 || free < (phone.matches ? 2 : 6);
    track.style.gridColumn = `${columns - free + 1} / -1`;
  }

  // Sprites: leaves (1 dark to 4 light) and roses (1 dark to 3 light).
  const leafShapes = [[".32", "321", ".1."], [".33.", "3221", ".21."], ["..3.", ".321", "3221", ".1.."], [".43.", "3321", "221.", "1..."], ["3.3", "232", "121", ".1."], [".343.", "3221.", "3221.", ".11.."], ["43", "32"], [".3.", "343", "232", ".1."], ["..33", ".322", "3221", "11.."], [".33..", "3222.", ".2211", "..11."], ["4.", "32", "21"], [".3.3.", "32323", ".222.", "..1.."]];
  const roseShapes = [[".22.", "2312", "2132", ".22."], [".2.", "232", ".2."], [".222.", "23312", "21132", "2312.", ".22.."], ["22", "32"]];
  // Ivy and roses only a step or two off the ground, so they read as a quiet texture.
  // Colours as little-endian RGBA words, for writing straight into pixel buffers.
  const word = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  };
  const words = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, word(v)]));
  const ivyColours = words({ 1: "#e2cdbb", 2: "#e9d8c9", 3: "#efe3d7", 4: "#f5ece3" });
  const stem = word("#dac3af");
  const roseColours = words({ 1: "#ebc2c6", 2: "#f1d1d3", 3: "#f6e1e1" });
  const leafColours = { 1: "#e2d0c2", 2: "#e9dacd", 3: "#efe3d8", 4: "#f5ece3" };
  const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const turn = (shape, o) => {
    let g = shape.map((row) => [...row.padEnd(Math.max(...shape.map((r) => r.length)), ".")]);
    const rotate = (m) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
    for (let k = 0; k < (o & 3); k++) g = rotate(g);
    if (o & 4) g = g.map((r) => r.slice().reverse());
    return g;
  };
  const seeded = (s) => () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);

  let leaves = [];
  let size = [0, 0];
  let panelCells = null; // the panel's solid part, in cells: leaves pass behind it
  // Drawn straight into the ground canvas, one pixel per 3px cell: no image to
  // encode, so a redraw keeps up with a resize.
  function drawGround() {
    const w = Math.ceil(section.clientWidth / cell);
    const h = Math.ceil(section.clientHeight / cell);
    if (!w || !h || (w === size[0] && h === size[1])) return;
    size = [w, h];
    const random = seeded(31);
    const small = phone.matches;
    const band = small ? 64 : 100;
    // The ivy fills the side margins outside the content width (1200px at
    // most, as in every section) and reaches a little way in; at least 40
    // cells, so narrower screens keep some.
    const margin = (section.querySelector(".reading-inner").getBoundingClientRect().left - section.getBoundingClientRect().left) / cell;
    const side = small ? 28 : Math.max(40, Math.round(margin) + 16);
    // Everything is written into plain pixel buffers (one 32-bit word per pixel)
    // and handed to the canvas once: far cheaper than a fillRect per pixel.
    ground.width = w;
    ground.height = h;
    const context = ground.getContext("2d");
    const image = context.createImageData(w, h);
    const out = new Uint32Array(image.data.buffer);
    out.fill(word("#fef6f0"));
    const peach = word("#fdf0e8");
    const blush = word("#f8dedf");
    const dot = (x, y, colour) => (out[y * w + x] = colour);
    // A tall, slow dither from the peach above, with its faint rose pattern,
    // into the pale ground.
    for (let y = 0; y < band; y++) {
      for (let x = 0; x < w; x++) {
        const t = y / band;
        const wave = 0.5 + 0.5 * Math.sin(x * 0.17 + y * 0.11) * Math.cos(x * 0.05 - y * 0.2);
        if (bayer[y % 4][x % 4] / 16 >= (1 - t) * (1 - t) + (wave - 0.5) * 0.35 * (1 - t)) continue;
        dot(x, y, peach);
        if (bayer[(y + 2) % 4][(x + 1) % 4] / 16 < (0.25 + 0.15 * Math.sin(x * 0.09) * Math.cos(y * 0.07)) * (1 - t) * (1 - t)) dot(x, y, blush);
      }
    }
    // The ivy is drawn on a half-size layer and scaled up, so its pixels are
    // twice as big (6px on screen).
    const lw = Math.ceil(w / 2);
    const lh = Math.ceil(h / 2);
    const reach = Math.round(side / 2);
    const layer = new Uint32Array(lw * lh); // 0 = nothing drawn
    const plot = (x, y, colour) => {
      if (x < 0 || y < 0 || x >= lw || y >= lh) return;
      layer[y * lw + x] = colour;
    };
    const sprite = (g, ox, oy, colours) => g.forEach((row, y) => row.forEach((v, k) => v !== "." && plot(ox + k, oy + y, colours[v])));
    const vine = (x0, low, high, top, inward, bush) => {
      let x = x0;
      let y = lh - 1;
      const points = [];
      while (y > top) {
        points.push([x, y]);
        if (random() < 0.4) x += random() < 0.5 + inward * 0.08 ? 1 : -1;
        x = Math.max(low, Math.min(high, x));
        y--;
        if (random() < 0.06 && y > top + 10) {
          let bx = x;
          let by = y;
          const length = 8 + Math.floor(random() * 18);
          const way = random() < 0.5 ? -1 : 1;
          for (let i = 0; i < length; i++) {
            points.push([bx, by]);
            bx = Math.max(low, Math.min(high, bx + (random() < 0.6 ? way : 0)));
            by -= random() < 0.7 ? 1 : 0;
          }
        }
      }
      points.forEach(([px, py]) => plot(px, py, stem));
      const roses = [];
      points.forEach(([px, py]) => {
        const t = (py - top) / (lh - top);
        if (random() < 0.1 + bush * 0.08 * (0.25 + t * 0.9)) {
          const spread = Math.round(1 + t * bush * 1.4);
          sprite(turn(leafShapes[Math.floor(random() * leafShapes.length)], Math.floor(random() * 8)), px - 1 + Math.round((random() - 0.5) * spread * 2), py - 1 + Math.round((random() - 0.5) * 3), ivyColours);
        }
        if (random() < 0.03) roses.push([px, py]);
      });
      roses.forEach(([px, py]) => sprite(turn(roseShapes[Math.floor(random() * roseShapes.length)], Math.floor(random() * 4)), px - 2 + Math.round((random() - 0.5) * 4), py - 2, roseColours));
    };
    const count = small ? 4 : 8;
    for (let k = 0; k < count; k++) {
      const f = (k + 0.5) / count;
      const top = Math.round(lh * (small ? 0.35 + (0.3 * ((k * 3) % count)) / count : 0.1 + (0.5 * ((k * 5) % count)) / count));
      const bush = small ? 3 : 4;
      vine(Math.round(1 + f * (reach - 2)), 0, reach + 1, top, 1, bush);
      vine(Math.round(lw - 2 - f * (reach - 2)), lw - reach - 2, lw - 1, top + 3, -1, bush);
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = layer[(y >> 1) * lw + (x >> 1)];
        if (v) out[y * w + x] = v;
      }
    }
    // The heading and card sit on a lighter panel painted into the ground,
    // like the pixel art box: solid inside, breaking into pixels over its
    // outer 8 cells (24px, inside its padding), so it dissolves into the ivy.
    const sectionBox = section.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    panelCells = null;
    if (panelBox.width) {
      const fill = word("#fffaf6");
      const pl = (panelBox.left - sectionBox.left) / cell;
      const pr = (panelBox.right - sectionBox.left) / cell;
      const pt = (panelBox.top - sectionBox.top) / cell;
      const pb = (panelBox.bottom - sectionBox.top) / cell;
      panelCells = [pl + 8, pt + 8, pr - pl - 16, pb - pt - 16];
      for (let y = Math.max(0, Math.floor(pt)); y < Math.min(h, Math.ceil(pb)); y++) {
        for (let x = Math.max(0, Math.floor(pl)); x < Math.min(w, Math.ceil(pr)); x++) {
          const e = Math.min(x + 0.5 - pl, pr - x - 0.5, y + 0.5 - pt, pb - y - 0.5);
          if (e >= 8 || (e > 0 && bayer[y % 4][x % 4] / 16 < e / 8)) out[y * w + x] = fill;
        }
      }
    }
    context.putImageData(image, 0, 0);

    leavesCanvas.width = w;
    leavesCanvas.height = h;
    leaves = Array.from({ length: small ? 10 : 24 }, () => ({
      x: side * 0.4 + random() * (w - 0.8 * side),
      y: band * 0.5 + random() * (h - band * 0.5),
      shape: Math.floor(random() * leafShapes.length),
      o: Math.floor(random() * 8),
      phase: random() * 6.28,
      speed: 0.05 + random() * 0.07,
    }));
    drawLeaves();
  }

  function drawLeaves() {
    const context = leavesCanvas.getContext("2d");
    context.clearRect(0, 0, leavesCanvas.width, leavesCanvas.height);
    context.save();
    if (panelCells) {
      context.beginPath();
      context.rect(0, 0, leavesCanvas.width, leavesCanvas.height);
      context.rect(...panelCells);
      context.clip("evenodd");
    }
    for (const leaf of leaves) {
      const ox = Math.round(leaf.x + Math.sin(leaf.phase) * 3);
      const oy = Math.round(leaf.y);
      turn(leafShapes[leaf.shape], leaf.o).forEach((row, y) =>
        row.forEach((v, k) => {
          if (v === ".") return;
          context.fillStyle = leafColours[v];
          context.fillRect(ox + k, oy + y, 1, 1);
        }),
      );
    }
    context.restore();
  }

  // The snail: one 3px step about every 400ms, turning at each end.
  let snailX = 0;
  let snailDir = 1;
  let talking = false;
  function crawl() {
    if (talking || track.hidden) return;
    const max = Math.max(0, track.clientWidth - 54);
    let next = snailX + 3 * snailDir;
    if (next > max || next < 0) {
      snailDir = -snailDir;
      next = Math.max(0, Math.min(max, next));
    }
    snailX = next;
    snail.style.left = `${snailX}px`;
    snail.dataset.frame = snail.dataset.frame === "1" ? "0" : "1";
    snail.dataset.dir = String(snailDir);
  }

  // What the snail says when clicked: the first line first, then the rest in a
  // shuffled order, every line once before any repeats. Keep each one short
  // (about 30 characters) so the bubble fits beside it on a phone.
  const lines = [
    "Wait for more books to come!",
    "Any page now…",
    "Slow and steady, I'm not used to rushing books.",
    "I'm saving this spot for you!",
    "Shh… someone is reading.",
    "I think I'm getting bored.",
    "This shelf won't fill itself, you know.",
    "I left some bookmarks. Hope it's not a big mess.",
    "Bored of clicking already?",
    "Careful, this plank is mine.",
    "I'd read too, but I'ts hard with no thumbs.",
    "Is the next one about snails?",
    "Lots of room space. Not for long tho...",
    "I'm a slow reader, apparently.",
    () => `Page ${books[0].dataset.page ?? "…"}? I'm faster than that.`,
    "Dust? Never heard of it.",
    "Keep reading, I'll wait here.",
  ];
  for (let i = lines.length - 1; i > 1; i--) {
    const j = 1 + Math.floor(Math.random() * i);
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  let said = 0;
  let typing = 0;
  let hush = 0;
  snail.addEventListener("click", () => {
    if (talking) return;
    talking = true;
    const next = lines[said++ % lines.length];
    const text = typeof next === "function" ? next() : next;
    line.textContent = text;
    status.textContent = text;
    let shown = still.matches ? text.length : 0;
    // The untyped rest is there but unseen, so words never jump to another line.
    const rest = document.createElement("span");
    rest.className = "snail-rest";
    const type = () => {
      rest.textContent = text.slice(shown);
      typed.replaceChildren(text.slice(0, shown), rest);
    };
    type();
    bubble.style.width = "";
    bubble.classList.remove("wrap");
    bubble.hidden = false;
    // The bubble opens to the right of the snail unless that would run past the
    // shelf; then it opens to the left. Measured with the full line in place.
    // A line too long for either side (on phones) wraps in the wider one.
    const shelf = shelves.getBoundingClientRect();
    const spot = snail.getBoundingClientRect();
    const right = shelf.right - spot.left - 6; // less its 3px outline
    const left = spot.right - shelf.left - 6;
    const full = bubble.offsetWidth;
    const most = Math.max(right, left);
    bubble.classList.toggle("wrap", full > most);
    // Whole 3px pixels wide, like the snail.
    bubble.style.width = `${full > most ? Math.floor(most / 3) * 3 : Math.ceil(full / 3) * 3}px`;
    snail.dataset.side = full > right && (full <= left || left > right) ? "right" : "left";
    snail.dataset.talk = "";
    clearInterval(typing);
    if (!still.matches) {
      typing = setInterval(() => {
        shown++;
        type();
        if (shown >= text.length) clearInterval(typing);
      }, 40);
    }
    clearTimeout(hush);
    hush = setTimeout(() => {
      clearInterval(typing);
      bubble.hidden = true;
      status.textContent = "";
      delete snail.dataset.talk;
      talking = false;
    }, text.length * 40 + 2400);
  });

  // Run only while the section is on screen, in the active world, in a visible
  // tab, and without reduced motion. Off-screen worlds can still count as
  // intersecting, so check the real box and the active world as well.
  let seen = false;
  let frame = 0;
  let last = 0;
  let ticks = 0;
  function tick(time) {
    frame = 0;
    if (!onScreen()) return;
    if (time - last > 66) {
      last = time;
      for (const leaf of leaves) {
        leaf.y += leaf.speed * 4;
        leaf.phase += 0.1;
        if (leaf.y > leavesCanvas.height) {
          leaf.y = (phone.matches ? 64 : 100) * 0.5;
          leaf.x = Math.random() * leavesCanvas.width;
        }
        if (Math.random() < 0.015) leaf.o = (leaf.o + 1) % 8;
      }
      drawLeaves();
      if (++ticks % 6 === 0) crawl();
    }
    frame = requestAnimationFrame(tick);
  }
  function onScreen() {
    const box = section.getBoundingClientRect();
    return !document.hidden && root.dataset.world === world.dataset.world && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  }
  function check() {
    if (!onScreen()) return;
    if (!seen) {
      seen = true;
      section.dataset.seen = "";
    }
    // Also catches up on a resize that happened off screen.
    if (sliding()) drawAhead();
    else drawGround();
    if (!frame && !still.matches) frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(check).observe(section);
  world.addEventListener("scroll", check, { passive: true });
  rail.addEventListener("scroll", check, { passive: true });
  new MutationObserver(check).observe(root, { attributes: true, attributeFilter: ["data-world"] });
  document.addEventListener("visibilitychange", check);
  still.addEventListener("change", check);

  // The first drawing is the slowest, so it is done while the page is idle, not
  // as the section scrolls in (the other Artistic grounds do the same).
  let aheadQueued = false;
  function drawAhead() {
    if (aheadQueued) return;
    aheadQueued = true;
    whenQuiet(() => {
      aheadQueued = false;
      drawGround();
    });
  }

  // Redraws at most once a frame on screen, and while the page is quiet off it.
  let groundQueued = false;
  function queueGround() {
    if (!seen) return drawAhead();
    if (groundQueued) return;
    groundQueued = true;
    requestAnimationFrame(() => {
      groundQueued = false;
      if (onScreen() && !sliding()) drawGround();
      else drawAhead();
    });
  }
  new ResizeObserver(() => {
    placeTrack();
    snailX = Math.min(snailX, Math.max(0, track.clientWidth - 54));
    snail.style.left = `${snailX}px`;
    queueGround();
  }).observe(section);
  // The panel is painted into the ground, so a taller or shorter one (once the
  // fonts are in, say) redraws the ground even at the same size.
  new ResizeObserver(() => {
    size = [0, 0];
    queueGround();
  }).observe(panel);

  // Spine colours. Each book gets its own colour from a walk along a small base
  // palette: its position steps by the golden ratio, so every new book lands
  // between earlier ones and no two books share a colour, however many there
  // are. A book can still pick its own with data-colour="#rrggbb" (say, the main
  // colour of its cover). The bands, accent line and title ink are derived, and
  // the spine is darkened or lightened until its title reads at 4.5:1 or more.
  // Base colours in hue order (teal, navy, plum, rose, ochre, olive), blended
  // around the colour wheel so the in-between colours stay as rich as these.
  const anchors = ["#2f5d62", "#2e3a5c", "#6a3e62", "#a25a63", "#c8913a", "#667537"];
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const luminance = (c) => {
    const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const toHsl = ([r, g, b]) => {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  };
  const fromHsl = ([h, s, l]) => {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r, g, b].map((v) => (v + l - c / 2) * 255);
  };
  const blend = (a, b, t) => {
    const [h1, s1, l1] = toHsl(a);
    const [h2, s2, l2] = toHsl(b);
    const turn = ((h2 - h1 + 540) % 360) - 180; // the short way round
    return fromHsl([(h1 + turn * t + 360) % 360, s1 + (s2 - s1) * t, l1 + (l2 - l1) * t]);
  };
  const pale = rgb("#fef6f0");
  const dark = rgb("#2e1f16");
  books.forEach((book, i) => {
    let main;
    if (book.dataset.colour) main = rgb(book.dataset.colour);
    else {
      const at = ((i * 0.6180339887) % 1) * anchors.length;
      const k = Math.floor(at);
      main = blend(rgb(anchors[k]), rgb(anchors[(k + 1) % anchors.length]), at - k);
    }
    const ink = contrast(main, pale) >= contrast(main, dark) ? pale : dark;
    for (let n = 0; n < 20 && contrast(main, ink) < 4.5; n++) main = mix(main, ink === pale ? [0, 0, 0] : [255, 255, 255], 0.06);
    book.style.setProperty("--book", hex(main));
    book.style.setProperty("--book-dark", hex(mix(main, [0, 0, 0], 0.4)));
    book.style.setProperty("--book-accent", hex(mix(main, [255, 240, 210], 0.72)));
    book.style.setProperty("--book-ink", hex(ink));
    if (!book.style.getPropertyValue("--book-height")) book.style.setProperty("--book-height", `${182 + ((i * 7) % 11)}px`);
  });

  show(0);
  placeTrack();
});

const start = Math.max(indexOf(location.hash), 0);
if (start) finishStart();
else continueStart();
rail.scrollTo({ left: start * rail.clientWidth, behavior: "auto" });
setCurrent(start);
