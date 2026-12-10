(() => {
  "use strict";
  const section = document.getElementById("who-i-coach");
  const grid = section?.querySelector(".scenario-grid");
  if (!grid) return;
  const cards = [...grid.querySelectorAll("[data-scenario]")];
  const panel = document.getElementById("scenario-panel");
  const copy = panel.querySelector(".scenario-copy");
  const contents = [copy.cloneNode(true)];
  for (const template of section.querySelectorAll("[data-scenario-content]")) {
    const content = document.createElement("div");
    content.className = "scenario-copy";
    content.append(template.content.cloneNode(true));
    contents[Number(template.dataset.scenarioContent)] = content;
  }
  const mobile = matchMedia("(max-width: 900px)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let selected = 0, generation = 0, animation, panelAnimation, frame, measuredWidth = 0;

  function placePanel(preserveAnchor = false, anchorTop) {
    const card = cards[selected];
    const before = anchorTop ?? card.getBoundingClientRect().top;
    const after = mobile.matches ? cards[Math.min(cards.length - 1, Math.floor(selected / 2) * 2 + 1)] : cards.at(-1);
    if (after.nextElementSibling === panel) return false;
    after.after(panel);
    // Keep the clicked row in the same visible position when removing a panel above it.
    if (preserveAnchor && mobile.matches) {
      const shift = card.getBoundingClientRect().top - before;
      if (Math.abs(shift) > 1) window.scrollBy({top: shift, behavior: "instant"});
    }
    return true;
  }

  function measurePanel() {
    if (mobile.matches || !panel.clientWidth) return;
    const measurer = document.createElement("div");
    measurer.className = "scenario-copy scenario-measurer";
    measurer.setAttribute("aria-hidden", "true");
    measurer.inert = true;
    // Measure outside the live region so this work is never announced.
    measurer.style.width = getComputedStyle(copy).width;
    section.append(measurer);
    let height = 0;
    for (const content of contents) {
      const clone = content.cloneNode(true);
      clone.querySelector("[id]")?.removeAttribute("id");
      measurer.replaceChildren(...clone.childNodes);
      height = Math.max(height, measurer.getBoundingClientRect().height);
    }
    measurer.remove();
    const style = getComputedStyle(panel);
    const spacing = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((total, key) => total + parseFloat(style[key]), 0);
    panel.style.setProperty("--scenario-panel-height", `${Math.ceil(height + spacing)}px`);
    measuredWidth = grid.clientWidth;
  }

  async function select(index) {
    if (index === selected) return;
    const token = ++generation;
    selected = index;
    animation?.cancel();
    panelAnimation?.cancel();
    cards.forEach((card, current) => card.setAttribute("aria-pressed", String(current === selected)));
    if (!motion.matches && copy.animate) {
      animation = copy.animate([{opacity: 1}, {opacity: 0}], {duration: 90, easing: "ease-out", fill: "forwards"});
      await animation.finished.catch(() => {});
      if (token !== generation) return;
    }
    animation?.cancel();
    const anchorTop = cards[index].getBoundingClientRect().top;
    copy.replaceChildren(...contents[index].cloneNode(true).childNodes);
    copy.querySelector("h4").id = "scenario-heading";
    const moved = placePanel(true, anchorTop);
    if (!motion.matches && copy.animate) {
      if (moved) panelAnimation = panel.animate([{opacity: .6, transform: "translateY(4px)"}, {opacity: 1, transform: "translateY(0)"}], {duration: 180, easing: "ease-out"});
      animation = copy.animate([{opacity: 0, transform: "translateY(5px)"}, {opacity: 1, transform: "translateY(0)"}], {duration: 180, easing: "ease-out"});
    }
  }

  cards.forEach((card, index) => {
    card.addEventListener("click", () => { void select(index); });
    card.addEventListener("keydown", event => {
      const next = {ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - 2, ArrowDown: index + 2, Home: 0, End: cards.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const target = Math.max(0, Math.min(cards.length - 1, next));
      cards[target].focus();
      void select(target);
    });
  });
  mobile.addEventListener("change", () => { placePanel(); measurePanel(); });
  motion.addEventListener("change", () => { if (motion.matches) { animation?.finish(); panelAnimation?.finish(); } });
  new ResizeObserver(() => {
    if (grid.clientWidth === measuredWidth) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measurePanel);
  }).observe(grid);
  document.fonts.ready.then(measurePanel);
  placePanel();
  measurePanel();
})();
