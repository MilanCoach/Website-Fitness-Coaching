(() => {
  "use strict";
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches || !("IntersectionObserver" in window)) return;
  const elements = [ ...document.querySelectorAll(".audience-section .section-heading, .audience-card, .audience-closing, .about-copy, .portrait-slot, .method-section > .section-heading, .method-row, .social-row, .social-introduction, .coaching-pricing") ];
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.remove("is-reveal-pending");
      observer.unobserve(entry.target);
    }
  }, {
    threshold: .08,
    rootMargin: "0px 0px -24px 0px"
  });
  for (const element of elements) {
    if (element.getBoundingClientRect().top < window.innerHeight - 24) continue;
    element.classList.add("scroll-reveal", "is-reveal-pending");
    if (element.matches(".audience-card")) {
      element.style.setProperty("--reveal-delay", `${[ ...element.parentElement.children ].indexOf(element) * 90}ms`);
    }
    observer.observe(element);
  }
  document.addEventListener("focusin", event => {
    const element = event.target.closest?.(".is-reveal-pending");
    if (!element) return;
    element.classList.remove("is-reveal-pending");
    observer.unobserve(element);
  });
  motion.addEventListener("change", () => {
    if (!motion.matches) return;
    observer.disconnect();
    elements.forEach(element => element.classList.remove("is-reveal-pending"));
  });
})();
