(() => {
  "use strict";
  const settings = window.COACHING_SITE || {};
  const isHome = document.body.dataset.page === "home";
  const isApplication = document.body.dataset.page === "application";
  const homeHref = isHome ? "#home" : "index.html#home";
  const methodHref = isHome ? "#about-me" : "index.html#about-me";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");
  let contactIsOpen = false;
  function expireApplicationDraft() {
    try { const draft = JSON.parse(sessionStorage.getItem("mg_application_draft") || "null"); if (!draft) return; if (draft.expiresAt <= Date.now()) sessionStorage.removeItem("mg_application_draft"); else window.setTimeout(expireApplicationDraft, draft.expiresAt - Date.now()); } catch {}
  }
  expireApplicationDraft();
  const languageControl = () => `<label class="language-control"><span class="sr-only">Website language</span><select class="language-select" aria-label="Website language"><option value="en">EN</option><option value="fr" disabled>FR · coming soon</option><option value="de" disabled>DE · coming soon</option><option value="sr" disabled>SR · coming soon</option></select><svg viewBox="0 0 10 7" aria-hidden="true"><path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></label>`;
  header.innerHTML = `\n    <div class="header-inner wide-container">\n      <a class="brand" href="${homeHref}" data-scroll="home" aria-label="Home">\n        <span class="brand-mark" data-brand-initials></span>\n        <span class="brand-name" data-brand-name></span>\n      </a>\n      <nav class="desktop-navigation" aria-label="Main navigation">\n        <a class="text-control" href="${methodHref}" data-scroll="about-me">About me</a>\n        <a class="text-control" href="faq.html">FAQ</a>\n        <button class="text-control" type="button" data-open-contact>Contact me</button>\n        <a class="text-control" href="#newsletter" data-scroll="newsletter">Newsletter</a>\n      </nav>\n      <div class="header-actions">\n        ${languageControl()}\n        <a class="button button-primary" href="application.html">Apply</a>\n        <button class="menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="mobile-navigation">\n          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>\n        </button>\n      </div>\n    </div>\n    <nav class="mobile-navigation" id="mobile-navigation" aria-label="Mobile navigation" hidden>\n      <a class="text-control" href="${methodHref}" data-scroll="about-me">About me</a>\n      <a class="text-control" href="faq.html">FAQ</a>\n      <button class="text-control" type="button" data-open-contact>Contact me</button>\n      <a class="text-control" href="#newsletter" data-scroll="newsletter">Newsletter</a>\n    </nav>`;
  const externalIcon = `<svg class="external-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 2h5v5M14 2 7 9M6 3H3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  footer.innerHTML = `\n    <span class="newsletter-cue" id="newsletter-cue" aria-hidden="true" hidden>\n      <svg viewBox="0 0 116 144" fill="none">\n        <path d="M14 8C54 14 91 47 84 84C80 106 66 119 52 135" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>\n        <path d="M51 111Q47 128 51 136Q65 133 77 124" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>\n      </svg>\n    </span>\n    <div class="footer-inner wide-container">\n      <div class="footer-details">\n        <p class="copyright" data-copyright></p>\n        <div class="footer-links-and-socials">\n          <nav class="footer-navigation" aria-label="Footer navigation">\n            <a href="${homeHref}" data-scroll="home">Home</a>\n            <a href="faq.html">FAQ</a>\n            <button class="text-control" type="button" data-open-contact>Contact me</button>\n            <a href="legal-notice.html">Legal notice</a>\n            <a href="privacy-policy.html">Privacy policy</a>\n            <a href="/client">Client login</a>\n            \n            \n            <a class="footer-phone" href="tel:+4915204380224">+49 1520 4380224</a>\n          </nav>\n          <div class="social-links" aria-label="Social media">\n            <a class="social-link" data-social="youtube" aria-label="YouTube — link not added yet" aria-disabled="true" title="YouTube">\n              <svg class="social-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" stroke="currentColor" stroke-width="1.5"/><path d="m10 9 5 3-5 3V9Z" fill="currentColor"/></svg>${externalIcon}\n            </a>\n            <a class="social-link" data-social="instagram" aria-label="Instagram — link not added yet" aria-disabled="true" title="Instagram">\n              <svg class="social-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.5"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>${externalIcon}\n            </a>\n            <a class="social-link" data-social="tiktok" aria-label="TikTok — link not added yet" aria-disabled="true" title="TikTok">\n              <svg class="social-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 2c.3 2.5 1.7 4.1 4.1 4.3v3.3a9.5 9.5 0 0 1-4.1-1.1v7.7a6.1 6.1 0 1 1-6.3-6.1h1v3.4a2.9 2.9 0 1 0 2 2.7V2h3.3Z" fill="currentColor"/></svg>${externalIcon}\n            </a>\n          </div>\n        </div>\n      </div>\n      <section class="newsletter" id="newsletter" aria-labelledby="newsletter-heading" tabindex="-1">\n        <h2 id="newsletter-heading">Newsletter</h2>\n        <form class="newsletter-form" id="newsletter-form" novalidate data-state="idle">\n          <div class="newsletter-row">\n            <div class="newsletter-field-wrap">\n              <label class="sr-only" for="newsletter-email">Your E-Mail</label>\n              <input id="newsletter-email" name="email" type="email" autocomplete="email" maxlength="254" placeholder="info@milangrubor.com" aria-describedby="newsletter-error newsletter-description">\n              <span class="newsletter-confirmation" id="newsletter-confirmation" aria-hidden="true">Check your E-Mail!</span>\n            </div>\n            <button class="button button-primary newsletter-submit" id="newsletter-submit" type="submit"><span class="newsletter-button-label">Sign Up</span><svg class="newsletter-button-check" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4 10-10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>\n          </div>\n          <div class="newsletter-error-track"><p class="newsletter-error" id="newsletter-error" role="alert"></p></div><p class="newsletter-description" id="newsletter-description">I frequently send extra articles, examples and guides via my newsletter for topics that don't make it into videos.</p>\n          <input class="bot-field" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">\n          <span class="sr-only" id="newsletter-status" role="status"></span>\n        </form>\n        \n      </section>\n    </div>`;
  if (isApplication) {
    header.innerHTML = `\n      <div class="application-header-inner">\n        <a class="brand" href="index.html#home" aria-label="Home"><span class="brand-mark" data-brand-initials></span><span class="brand-name" data-brand-name></span></a>\n        <a class="text-control application-return" href="index.html#home">Return</a>\n        <div class="header-actions">${languageControl()}</div>\n      </div>`;
    footer.innerHTML = `<nav class="application-footer-nav" aria-label="Application footer"><a href="legal-notice.html">Legal notice</a><a href="privacy-policy.html" target="_blank" rel="noopener" aria-label="Privacy policy (opens in a new tab)">Privacy policy</a><button class="text-control" type="button" data-open-contact>Contact me</button></nav>`;
  }
  header.querySelector("[data-brand-initials]").setAttribute("aria-hidden", "true");
  header.querySelector("[data-brand-name]").textContent = settings.name || "Milan Grubor";
  const copyright = footer.querySelector("[data-copyright]");
  if (copyright) {
    const mark = document.createElement("span");
    mark.className = "monogram";
    mark.setAttribute("aria-hidden", "true");
    copyright.append(mark, document.createTextNode("© 2026 Milan Grubor. All rights reserved."));
  }
  footer.querySelectorAll("[data-social]").forEach(link => {
    const url = settings.socials?.[link.dataset.social];
    if (!url || !/^https?:\/\//i.test(url)) return;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.removeAttribute("aria-disabled");
    link.setAttribute("aria-label", `${link.title} (opens in a new tab)`);
  });
  document.getElementById("contact-root").innerHTML = `
    <div class="contact-overlay" id="contact-overlay" hidden>
      <section class="contact-panel" id="contact-panel" role="dialog" aria-modal="false" aria-labelledby="contact-heading" tabindex="-1">
        <button class="close-contact" type="button" aria-label="Close contact form" data-close-contact><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
        <h2 id="contact-heading">Contact me</h2>
        <form id="contact-form" autocomplete="on" novalidate>
          <div class="name-address-row">
            <div class="contact-field"><label for="contact-name">Name</label><input id="contact-name" name="name" type="text" autocomplete="name" required data-field-limit="name" data-field-label="Name" placeholder="e.g. Milan Grubor"></div>
            <fieldset class="salutation-field"><legend class="sr-only">Salutation</legend><div class="salutation-pill"><label><input type="radio" name="salutation" value="Mr."><span>Mr</span></label><label><input type="radio" name="salutation" value="Ms."><span>Ms</span></label><label><input type="radio" name="salutation" value="" checked><span>None</span></label></div></fieldset>
          </div>
          <div class="contact-field"><label for="contact-email">Email</label><input id="contact-email" name="email" type="email" autocomplete="email" inputmode="email" required data-field-limit="email" data-field-label="Email" placeholder="e.g. info@milangrubor.com"></div>
          <div class="contact-field"><label for="contact-message">Your message</label><textarea id="contact-message" name="message" required aria-describedby="contact-privacy" data-field-limit="message" data-field-label="Your message" placeholder="I'd like help building muscle and making my training more consistent."></textarea></div>
          <p class="contact-privacy form-privacy-disclosure" id="contact-privacy">You can read how your information is handled in the <a href="privacy-policy.html" target="_blank" rel="noopener" aria-label="Privacy policy (opens in a new tab)">privacy policy</a>.<br><em>(Please do not send sensitive data via this form)</em></p>
          <p class="contact-feedback" id="contact-feedback" role="status"></p>
          <input class="bot-field" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
          <div class="contact-bottom"><p class="contact-response-note">I’ll reply to the email address you enter here.</p><div class="contact-actions"><button class="button button-secondary" id="delete-contact" type="button">Delete</button><button class="button button-primary" id="contact-send" type="submit">Send</button></div></div>
        </form>
        <div class="contact-confirmation" id="contact-confirmation" role="status" tabindex="-1" hidden><svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="28" stroke="currentColor" stroke-width="2"/><path d="m18 32 9 9 19-20" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><h3>Message sent!</h3></div>
      </section>
    </div>`;
  const menuToggle = header.querySelector(".menu-toggle");
  const mobileNavigation = document.getElementById("mobile-navigation");
  function closeMenu() {
    if (!mobileNavigation || !menuToggle) return;
    mobileNavigation.hidden = true;
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Open navigation");
  }
  menuToggle?.addEventListener("click", () => {
    const open = menuToggle.getAttribute("aria-expanded") !== "true";
    mobileNavigation.hidden = !open;
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });
  document.addEventListener("pointerdown", event => {
    if (!header.contains(event.target)) closeMenu();
  });
  const desktopBreakpoint = window.matchMedia("(min-width: 901px)");
  desktopBreakpoint.addEventListener("change", () => {
    if (desktopBreakpoint.matches) closeMenu();
  });
  function updateHeader() {
    let progress = 0;
    if (isHome && !contactIsOpen) {
      const rect = footer.getBoundingClientRect();
      const visible = Math.max(0, Math.min(window.innerHeight, rect.bottom) - Math.max(0, rect.top));
      const collisionHeight = Math.min(rect.height, window.innerHeight - header.offsetHeight);
      progress = Math.min(1, visible / Math.max(1, collisionHeight));
    }
    const fullyHidden = progress >= .999;
    if (fullyHidden && header.contains(document.activeElement)) {
      document.getElementById("newsletter")?.focus({
        preventScroll: true
      });
    }
    header.style.setProperty("--header-lift", `${progress * 100}%`);
    header.toggleAttribute("data-fully-hidden", fullyHidden);
    header.toggleAttribute("data-over-hero", isHome && window.scrollY < (document.querySelector(".hero")?.offsetHeight || 0));
    header.inert = fullyHidden;
    if (fullyHidden) header.setAttribute("aria-hidden", "true"); else header.removeAttribute("aria-hidden");
  }
  let heroPeekShift = 0;
  function updateHeroPeek() {
    const clip = document.querySelector(".hero-peek-clip"), peek = clip?.querySelector("a");
    if (!peek) return;
    const shift = heroPeekShift = Math.max(heroPeekShift, Math.min(clip.offsetHeight, Math.max(0, window.scrollY)));
    clip.style.setProperty("--hero-peek-shift", shift + "px");
    peek.tabIndex = shift >= clip.offsetHeight ? -1 : 0;
  }
  updateHeroPeek();
  let headerFrame = 0;
  window.addEventListener("scroll", () => {
    if (headerFrame) return;
    headerFrame = requestAnimationFrame(() => {
      headerFrame = 0;
      updateHeader();
      updateHeroPeek();
      positionContactDialog();
    });
  }, {
    passive: true
  });
  window.addEventListener("resize", updateHeader);
  new ResizeObserver(updateHeader).observe(footer);
  const contactOverlay = document.getElementById("contact-overlay");
  const contactPanel = document.getElementById("contact-panel");
  const contactForm = document.getElementById("contact-form");
  const backgroundElements = [ document.getElementById("main-content") ];
  const draftLifetime = 1e4;
  let draftExpiresAt = 0;
  let draftTimer = 0;
  let previousFocus = null;
  let contactIsClosing = false;
  function clearContactDraft() {
    window.clearTimeout(draftTimer);
    draftTimer = 0;
    draftExpiresAt = 0;
    contactForm.reset();
    contactForm.querySelectorAll(".field-error").forEach(error => error.remove());
    contactForm.querySelectorAll("input, textarea, select").forEach(field => {
      field.setCustomValidity("");
      field.removeAttribute("aria-invalid");
    });
    document.getElementById("contact-feedback").textContent = "";
  }
  function expireDraftIfNeeded() {
    if (!contactIsOpen && draftExpiresAt && Date.now() >= draftExpiresAt) clearContactDraft();
  }
  function openContact() {
    if (contactIsOpen) return;
    expireDraftIfNeeded();
    window.clearTimeout(draftTimer);
    draftTimer = 0;
    draftExpiresAt = 0;
    previousFocus = document.activeElement;
    closeMenu();
    contactForm.hidden = false;
    document.getElementById("contact-confirmation").hidden = true;
    contactPanel.classList.remove("is-confirmed");
    contactPanel.querySelector("[data-close-contact]").hidden = false;
    contactPanel.querySelector("h2").hidden = false;
    contactIsOpen = true;
    contactOverlay.hidden = false;
    document.body.classList.add("contact-is-open");
    backgroundElements.forEach(element => {
      element.inert = true;
    });
    updateHeader();
    positionContactDialog();
    document.getElementById("contact-name").focus({
      preventScroll: true
    });
  }
  function closeContact(discard = false, restoreFocus = true, fromChrome = false) {
    if (!contactIsOpen || contactIsClosing) return;
    contactIsClosing = true;
    clearTimeout(confirmationTimer);
    const animations = [];
    function finish() {
      contactIsOpen = false;
      contactOverlay.hidden = true;
      animations.forEach(animation => animation.cancel());
      contactIsClosing = false;
      document.body.classList.remove("contact-is-open");
      backgroundElements.forEach(element => {
        element.inert = false;
      });
      if (discard) {
        clearContactDraft();
      } else {
        window.clearTimeout(draftTimer);
        draftExpiresAt = Date.now() + draftLifetime;
        draftTimer = window.setTimeout(expireDraftIfNeeded, draftLifetime);
      }
      if (fromChrome) requestAnimationFrame(updateHeader); else updateHeader();
      if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected && !previousFocus.closest("[inert]")) {
        previousFocus.focus({
          preventScroll: true
        });
      }
    }
    if (reducedMotion.matches) {
      finish();
      return;
    }
    try {
      animations.push(contactOverlay.animate([ {
        opacity: 1
      }, {
        opacity: 0
      } ], {
        duration: 140,
        easing: "ease-in",
        fill: "forwards"
      }));
      animations.push(contactPanel.animate([ {
        opacity: 1,
        transform: "translateX(-50%)"
      }, {
        opacity: 0,
        transform: "translate(-50%, 7px)"
      } ], {
        duration: 150,
        easing: "ease-in",
        fill: "forwards"
      }));
      Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
    } catch {
      finish();
    }
  }
  document.querySelectorAll("[data-open-contact]").forEach(button => button.addEventListener("click", openContact));
  document.querySelector("[data-close-contact]").addEventListener("click", () => closeContact());
  document.getElementById("delete-contact").addEventListener("click", () => closeContact(true));
  contactOverlay.addEventListener("pointerdown", event => {
    if (event.target === contactOverlay) closeContact();
  });
  document.addEventListener("pointerdown", event => {
    if (contactIsOpen && contactPanel.classList.contains("is-confirmed") && !event.target.closest?.("#contact-confirmation svg")) closeContact(true);
  });
  document.addEventListener("visibilitychange", expireDraftIfNeeded);
  window.addEventListener("pageshow", expireDraftIfNeeded);
  let confirmationTimer;
  window.addEventListener("coaching:contact-sent", () => {
    clearContactDraft();
    if (!contactIsOpen) return;
    contactForm.hidden = true;
    contactPanel.querySelector("h2").hidden = true;
    contactPanel.classList.add("is-confirmed");
    contactPanel.querySelector("[data-close-contact]").hidden = true;
    const confirmation = document.getElementById("contact-confirmation");
    confirmation.hidden = false;
    confirmation.focus({preventScroll: true});
    if (!reducedMotion.matches) confirmation.animate([{opacity: 0, transform: "scale(.97)"}, {opacity: 1, transform: "scale(1)"}], {duration: 280, easing: "ease-out"});
    positionContactDialog();
    clearTimeout(confirmationTimer);
    confirmationTimer = setTimeout(() => closeContact(true), 2200);
  });
  document.addEventListener("click", event => {
    if (!contactIsOpen || !(event.target instanceof Element)) return;
    const control = event.target.closest("a, button, input");
    if (!control || !(header.contains(control) || footer.contains(control))) return;
    if (control.matches("[data-open-contact], .menu-toggle, [aria-disabled='true'], [target='_blank']")) return;
    closeContact(false, false, true);
  }, {
    capture: true
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (contactIsOpen) closeContact(); else if (mobileNavigation && !mobileNavigation.hidden) {
        closeMenu();
        menuToggle.focus();
      }
      return;
    }
    if (!contactIsOpen || event.key !== "Tab") return;
    const selector = "button:not(:disabled):not([aria-disabled='true']), input:not(:disabled):not([tabindex='-1']), textarea:not(:disabled), select:not(:disabled), a[href]";
    const focusables = [ header, contactPanel, footer ].flatMap(area => [ ...area.querySelectorAll(selector) ]).filter(element => {
      const rect = element.getBoundingClientRect();
      const reachable = contactPanel.contains(element) || rect.bottom > 0 && rect.top < window.innerHeight;
      return rect.width > 0 && rect.height > 0 && reachable && !element.closest("[hidden], [inert]");
    });
    if (!focusables.length) return;
    const current = focusables.indexOf(document.activeElement);
    const next = event.shiftKey ? current <= 0 ? focusables.length - 1 : current - 1 : (current + 1) % focusables.length;
    event.preventDefault();
    focusables[next].focus({
      preventScroll: !contactPanel.contains(focusables[next])
    });
  });
  const newsletterCue = document.getElementById("newsletter-cue");
  let cueTimer = 0;
  let activeScroll = null;
  function hideNewsletterCue() {
    if (!newsletterCue) return;
    window.clearTimeout(cueTimer);
    newsletterCue.hidden = true;
    newsletterCue.classList.remove("is-jumping");
  }
  function showNewsletterCue() {
    if (!newsletterCue) return;
    hideNewsletterCue();
    positionNewsletterCue();
    newsletterCue.hidden = false;
    if (!reducedMotion.matches) newsletterCue.classList.add("is-jumping");
    cueTimer = window.setTimeout(hideNewsletterCue, 3e3);
  }
  function positionNewsletterCue() {
    if (!newsletterCue) return;
    const newsletter = document.getElementById("newsletter").getBoundingClientRect();
    const footerBounds = footer.getBoundingClientRect();
    const mobile = window.matchMedia("(max-width: 640px)").matches;
    const center = newsletter.left + newsletter.width * (mobile ? .76 : .5);
    newsletterCue.style.setProperty("--newsletter-cue-left", `${center - footerBounds.left}px`);
  }
  window.addEventListener("resize", positionNewsletterCue);
  newsletterCue?.addEventListener("animationend", hideNewsletterCue);
  function positionContactDialog() {
    if (!contactIsOpen) return;
    const safeTop = header.inert ? 16 : header.getBoundingClientRect().bottom + 16;
    const safeBottom = Math.max(safeTop + 180, window.innerHeight - 16);
    const maximum = Math.max(180, safeBottom - safeTop);
    contactOverlay.style.setProperty("--contact-max-height", `${maximum}px`);
    const height = contactPanel.getBoundingClientRect().height;
    const centred = (window.innerHeight - height) / 2;
    const top = Math.max(safeTop, Math.min(centred, safeBottom - height));
    contactOverlay.style.setProperty("--contact-top", `${top}px`);
  }
  window.addEventListener("resize", positionContactDialog);
  new ResizeObserver(positionContactDialog).observe(contactPanel);
  function scrollAndWait(top, onSettled, slowSection = "") {
    if (activeScroll) activeScroll.abort();
    const operation = new AbortController;
    activeScroll = operation;
    hideNewsletterCue();
    const target = Math.max(0, Math.min(top, document.documentElement.scrollHeight - window.innerHeight));
    const startedAt = performance.now();
    let lastPosition = window.scrollY;
    let stableSince = startedAt;
    const cancel = () => operation.abort();
    window.addEventListener("wheel", cancel, {
      passive: true,
      signal: operation.signal
    });
    window.addEventListener("touchstart", cancel, {
      passive: true,
      signal: operation.signal
    });
    window.addEventListener("keydown", event => {
      if ([ "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " " ].includes(event.key)) cancel();
    }, {
      signal: operation.signal
    });
    const initial = window.scrollY;
    const distance = Math.abs(target - initial);
    let duration = 0;
    if (!reducedMotion.matches && distance > 2) {
      if (slowSection === "newsletter") duration = Math.min(2300, 500 + distance * .35) / 1.2;
      if (slowSection === "who-i-coach") duration = 1350;
    }
    function observeScroll(now) {
      if (operation.signal.aborted) return;
      const position = window.scrollY;
      if (Math.abs(position - lastPosition) > .5) stableSince = now;
      lastPosition = position;
      if (Math.abs(position - target) <= 2 && now - stableSince >= 120) {
        operation.abort();
        activeScroll = null;
        if (onSettled) onSettled();
      } else if (now - startedAt < 8e3) {
        requestAnimationFrame(observeScroll);
      } else {
        operation.abort();
        activeScroll = null;
      }
    }
    if (duration) {
      function animateScroll(now) {
        if (operation.signal.aborted) return;
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        window.scrollTo({
          top: initial + (target - initial) * eased,
          behavior: "instant"
        });
        if (progress < 1) requestAnimationFrame(animateScroll); else {
          lastPosition = window.scrollY;
          stableSince = now;
          requestAnimationFrame(observeScroll);
        }
      }
      requestAnimationFrame(animateScroll);
    } else {
      window.scrollTo({
        top: target,
        behavior: reducedMotion.matches ? "instant" : "smooth"
      });
      requestAnimationFrame(observeScroll);
    }
  }
  function goToSection(id) {
    const target = document.getElementById(id);
    if (!target) return;
    closeMenu();
    let top = 0;
    if (id === "newsletter") {
      const bottom = document.documentElement.scrollHeight - window.innerHeight;
      const newsletterTop = target.getBoundingClientRect().top + window.scrollY;
      top = Math.min(bottom, newsletterTop - (isHome ? 16 : header.offsetHeight + 16));
    } else if (id !== "home") top = target.getBoundingClientRect().top + window.scrollY - header.offsetHeight - (id === "who-i-coach" ? 0 : 30);
    scrollAndWait(top, () => {
      if (id === "newsletter") {
        target.focus({
          preventScroll: true
        });
        showNewsletterCue();
      } else if (id !== "home") {
        target.focus({
          preventScroll: true
        });
      } else {
        document.getElementById("main-content").focus({
          preventScroll: true
        });
      }
    }, id);
  }
  document.querySelectorAll("[data-scroll]").forEach(link => {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const id = link.dataset.scroll;
      if (!document.getElementById(id)) return;
      event.preventDefault();
      goToSection(id);
    });
  });
  document.querySelectorAll("[data-media]").forEach(slot => {
    const media = slot.dataset.media === "portrait" ? settings.portrait : settings.coachingImages?.[Number(slot.dataset.mediaIndex)];
    if (!media?.src) return;
    const image = document.createElement("img");
    image.alt = media.alt || "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("load", () => {
      slot.classList.add("has-image");
      slot.removeAttribute("role");
      slot.removeAttribute("aria-label");
    });
    image.addEventListener("error", () => image.remove());
    image.src = media.src;
    slot.append(image);
  });
  const hero = document.querySelector(".hero");
  const video = document.getElementById("hero-video");
  const videoToggle = document.getElementById("video-toggle");
  if (hero && settings.heroPoster) {
    hero.style.setProperty("--hero-poster", `url(${JSON.stringify(settings.heroPoster)})`);
    hero.classList.add("has-poster", "has-media");
    video.poster = settings.heroPoster;
  }
  if (hero && settings.heroVideo) {
    video.hidden = false;
    video.muted = true;
    video.src = settings.heroVideo;
    const updateVideoButton = () => {
      videoToggle.textContent = video.paused ? "Play video" : "Pause video";
    };
    video.addEventListener("loadeddata", () => {
      hero.classList.add("has-media");
      videoToggle.hidden = false;
      updateVideoButton();
    });
    video.addEventListener("play", updateVideoButton);
    video.addEventListener("pause", updateVideoButton);
    video.addEventListener("error", () => {
      video.hidden = true;
      videoToggle.hidden = true;
      if (!settings.heroPoster) hero.classList.remove("has-media");
    });
    videoToggle.addEventListener("click", () => {
      if (video.paused) video.play().catch(updateVideoButton); else video.pause();
    });
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches) video.pause();
    });
    if (!reducedMotion.matches) video.play().catch(updateVideoButton);
  }
  function handleInitialHash() {
    const id = window.location.hash.slice(1);
    if (id === "newsletter" || isHome && [ "home", "who-i-coach", "how-i-coach" ].includes(id)) goToSection(id);
    updateHeader();
  }
  if (document.readyState === "complete") handleInitialHash(); else window.addEventListener("load", handleInitialHash, {
    once: true
  });
  updateHeader();
  window.CoachUI = {
    notify(message) {
      let popup = document.getElementById("public-notification");
      if (!popup) {
        popup = document.createElement("div");
        popup.id = "public-notification";
        popup.className = "public-notification";
        popup.setAttribute("role", "alert");
        document.body.append(popup);
      }
      clearTimeout(popup.hideTimer);
      popup.textContent = message;
      popup.hidden = false;
      popup.hideTimer = setTimeout(() => { popup.hidden = true; }, 4000);
    },
    hideNewsletterCue() {
      activeScroll?.abort();
      activeScroll = null;
      hideNewsletterCue();
    },
    updateHeader: updateHeader
  };

  let shareTimer;
  document.getElementById("share-website")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    const url = new URL("/", location.href).href, status = document.getElementById("share-status");
    if (navigator.share) {
      try { await navigator.share({title: "Milan Grubor · Fitness coaching", url}); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.classList.add("sr-only"); status.textContent = "Link copied!";
      clearTimeout(shareTimer); button.classList.add("is-copied");
      button.setAttribute("aria-label", "Link copied!");
      shareTimer = setTimeout(() => {button.classList.remove("is-copied"); button.removeAttribute("aria-label"); status.textContent = "";}, 3000);
    }
    catch {
      status.classList.remove("sr-only"); status.textContent = "Copy this link: ";
      const input = document.createElement("input"); input.value = url; input.readOnly = true; input.setAttribute("aria-label", "Website link"); status.append(input); input.focus(); input.select();
    }
  });
})();
