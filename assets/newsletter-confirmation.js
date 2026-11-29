(() => {
  "use strict";
  const card = document.getElementById("subscription-confirmation");
  if (!card) return;
  const heading = document.getElementById("subscription-heading");
  const note = document.getElementById("subscription-note");
  const check = document.getElementById("subscription-check");
  const retry = document.getElementById("subscription-retry");
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  const alreadyConfirmed = history.state?.newsletterConfirmed === true;
  // Remove the token from the address bar before sending the confirmation.
  history.replaceState(alreadyConfirmed ? { newsletterConfirmed: true } : null, "", location.pathname);
  let busy = false;

  function success() {
    heading.textContent = "You're subscribed.";
    note.textContent = "You may close this window.";
    note.hidden = false;
    check.hidden = false;
    retry.hidden = true;
    card.dataset.state = "success";
    card.classList.add("is-confirmed");
    card.removeAttribute("aria-busy");
    history.replaceState({ newsletterConfirmed: true }, "", location.pathname);
    document.title = "You're subscribed. | Milan Grubor";
  }

  async function confirm() {
    if (busy) return;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      heading.textContent = "This confirmation link is invalid.";
      note.textContent = "Please use the link in your confirmation email.";
      note.hidden = false;
      card.dataset.state = "error";
      card.removeAttribute("aria-busy");
      return;
    }
    busy = true;
    card.dataset.state = "pending";
    card.setAttribute("aria-busy", "true");
    heading.textContent = "Confirming your subscription…";
    note.hidden = true;
    retry.hidden = true;
    try {
      const response = await fetch("/api/newsletter/confirm", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }), signal: AbortSignal.timeout(20000)
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        const failure = new Error("Confirmation failed");
        failure.code = result.code;
        throw failure;
      }
      success();
    } catch (error) {
      const expired = ["expired_confirmation", "used_confirmation"].includes(error.code);
      heading.textContent = expired ? "This confirmation link has expired." : "We couldn’t confirm your subscription.";
      note.textContent = expired ? "Please sign up for the newsletter again." : "Please try again in a moment.";
      note.hidden = false;
      retry.hidden = expired;
      card.dataset.state = "error";
      card.removeAttribute("aria-busy");
    } finally {
      busy = false;
    }
  }

  retry.addEventListener("click", confirm);
  if (alreadyConfirmed && !token) success(); else confirm();
})();
