(() => {
  "use strict";
  const host = document.getElementById("social-video-rows");
  if (!host) return;
  const dialog = document.getElementById("social-video-dialog");
  const player = document.getElementById("social-video-player");
  const heading = document.getElementById("video-dialog-heading");
  const original = document.getElementById("social-video-original");
  const links = window.CoachVideoLinks;
  const platforms = [ {
    id: "youtube",
    name: "YouTube",
    count: 1,
    icon: "<rect x=\"2\" y=\"5\" width=\"20\" height=\"14\" rx=\"4\"/><path d=\"m10 9 5 3-5 3V9Z\" fill=\"currentColor\" stroke=\"none\"/>"
  }, {
    id: "instagram",
    name: "Instagram",
    count: 2,
    icon: "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><circle cx=\"17.5\" cy=\"6.5\" r=\"1\" fill=\"currentColor\" stroke=\"none\"/>"
  }, {
    id: "tiktok",
    name: "TikTok",
    count: 2,
    icon: "<path d=\"M14 3v12.5a4.5 4.5 0 1 1-4.5-4.5H11v3H9.5a1.5 1.5 0 1 0 1.5 1.5V3h3Zm0 0c.3 3.2 2 5 5 5v3c-2 0-3.8-.6-5-1.7\"/>"
  } ];
  const playIcon = "<svg viewBox=\"0 0 24 24\" fill=\"none\" aria-hidden=\"true\"><path d=\"m9 5 10 7-10 7V5Z\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/></svg>";
  let activeTrigger = null;
  function showVideo(event, platform, video) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !video.playback || typeof dialog.showModal !== "function") return;
    event.preventDefault();
    activeTrigger = event.currentTarget;
    heading.textContent = video.title || `Watch on ${platform.name}`;
    original.href = video.href;
    original.textContent = `Open on ${platform.name}`;
    original.hidden = false;
    dialog.dataset.platform = platform.id;
    player.replaceChildren();
    if (video.playback.type === "file") {
      const media = document.createElement("video");
      media.src = video.playback.url;
      media.controls = true;
      media.playsInline = true;
      media.preload = "none";
      if (video.poster) media.poster = video.poster;
      player.append(media);
    } else {
      const consent = document.createElement("div");
      consent.className = "video-consent";
      const text = document.createElement("p");
      text.textContent = `Playing this video connects to ${platform.name}, which may use cookies.`;
      const load = document.createElement("button");
      load.type = "button";
      load.className = "button button-primary";
      load.textContent = "Load video";
      load.addEventListener("click", () => {
        const frame = document.createElement("iframe");
        frame.src = video.playback.url;
        frame.title = video.title || `${platform.name} video`;
        frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
        frame.allowFullscreen = true;
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        player.replaceChildren(frame);
        frame.focus();
      }, {
        once: true
      });
      consent.append(text, load);
      player.append(consent);
    }
    dialog.showModal();
    document.body.classList.add("video-is-open");
  }
  function render(data = {}) {
    for (const platform of platforms) {
      let row = host.querySelector(`[data-platform="${platform.id}"]`);
      if (!row) {
        row = document.createElement("div");
        row.className = "social-row";
        row.dataset.platform = platform.id;
        host.append(row);
      }
      const tiles = document.createElement("div");
      tiles.className = "social-tiles";
      tiles.setAttribute("role", "group");
      tiles.setAttribute("aria-label", platform.id === "instagram" ? "Instagram Reels" : `${platform.name} videos`);
      const settings = data[platform.id] || {};
      for (let index = 0; index < platform.count; index++) {
        const entry = Array.isArray(settings.videos) ? settings.videos[index] : null;
        const video = links.video(platform.id, entry || {}, window.location.href);
        const tile = document.createElement(video.href ? "a" : "button");
        tile.className = "social-tile";
        if (video.href) {
          tile.href = video.href;
          tile.target = "_blank";
          tile.rel = "noopener noreferrer";
          tile.setAttribute("aria-label", video.title || `${platform.name} video ${index + 1}`);
          if (video.playback) {
            tile.setAttribute("aria-haspopup", "dialog");
            tile.addEventListener("click", event => showVideo(event, platform, video));
          }
        } else {
          tile.type = "button";
          tile.disabled = true;
          tile.setAttribute("aria-label", `${platform.name} video coming soon`);
        }
        if (video.poster) {
          const poster = document.createElement("img");
          poster.src = video.poster;
          poster.alt = "";
          poster.loading = "lazy";
          tile.append(poster);
          const play = document.createElement("span");
          play.className = "social-tile-play";
          play.innerHTML = playIcon;
          tile.append(play);
        } else {
          const placeholder = document.createElement("span");
          placeholder.className = "social-tile-placeholder";
          placeholder.innerHTML = playIcon;
          const label = document.createElement("span");
          label.textContent = video.href ? video.title || (platform.id === "instagram" ? "Open Reel" : "Watch video") : "Video coming soon";
          placeholder.append(label);
          tile.append(placeholder);
        }
        tiles.append(tile);
      }
      const profile = links.profile(platform.id, settings.profile || window.COACHING_SITE?.socials?.[platform.id]);
      const icon = document.createElement(profile ? "a" : "span");
      icon.className = "social-platform";
      icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${platform.icon}</svg>`;
      if (profile) {
        icon.insertAdjacentHTML("beforeend", '<svg class="external-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 2h5v5M14 2 7 9M6 3H3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" stroke="currentColor" stroke-width="1.3"/></svg>');
        icon.href = profile;
        icon.target = "_blank";
        icon.rel = "noopener noreferrer";
        icon.setAttribute("aria-label", `${platform.name} profile (opens in a new tab)`);
        icon.title = `Visit my ${platform.name} profile`;
      } else {
        icon.setAttribute("role", "img");
        icon.setAttribute("aria-label", `${platform.name} profile link coming soon`);
        icon.title = `${platform.name} profile link coming soon`;
      }
      // DOM order follows the visible order, including TikTok's right-hand link.
      if (platform.id === "tiktok") row.replaceChildren(tiles, icon);
      else row.replaceChildren(icon, tiles);
    }
  }
  dialog.querySelector(".video-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    const box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
  });
  dialog.addEventListener("close", () => {
    const media = player.querySelector("video");
    if (media) media.pause();
    player.replaceChildren();
    document.body.classList.remove("video-is-open");
    activeTrigger?.focus({
      preventScroll: true
    });
    activeTrigger = null;
  });
  window.addEventListener("pagehide", () => {
    if (dialog.open) dialog.close();
    player.replaceChildren();
    document.body.classList.remove("video-is-open");
  });
  render();
  fetch("assets/social-videos.json", {
    credentials: "same-origin"
  }).then(response => response.ok ? response.json() : Promise.reject(new Error("Video selection unavailable"))).then(data => render(data && typeof data === "object" ? data : {})).catch(() => {});
})();
