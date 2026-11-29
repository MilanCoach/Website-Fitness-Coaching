(() => {
  "use strict";
  const domains = {
    youtube: [ "youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be" ],
    tiktok: [ "tiktok.com", "www.tiktok.com" ],
    instagram: [ "instagram.com", "www.instagram.com" ]
  };
  function profile(platform, value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && domains[platform]?.includes(url.hostname) ? url.href : "";
    } catch {
      return "";
    }
  }
  function localMedia(value, base) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value, base);
      const origin = new URL(base).origin;
      return [ "https:", "http:" ].includes(url.protocol) && url.origin === origin && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }
  function video(platform, entry = {}, base = "https://coaching.example/") {
    const href = profile(platform, entry.url);
    const title = typeof entry.title === "string" ? entry.title.trim().slice(0, 160) : "";
    const poster = localMedia(entry.poster, base);
    const source = platform === "instagram" ? "" : localMedia(entry.source, base);
    let embed = "";
    if (href) {
      const url = new URL(href);
      if (platform === "youtube") {
        const id = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)\/?$/)?.[1];
        if (/^[\w-]{11}$/.test(id || "")) embed = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
      } else if (platform === "tiktok") {
        const id = url.pathname.match(/^\/@[^/]+\/video\/(\d{15,25})\/?$/)?.[1];
        if (id) embed = `https://www.tiktok.com/player/v1/${id}?autoplay=1&rel=0`;
      } else if (platform === "instagram" && !/^\/(?:reel|p)\/[\w-]+\/?$/.test(url.pathname)) {
        return {
          href: "",
          title: title,
          poster: poster,
          playback: null
        };
      }
    }
    const validPost = platform === "instagram" ? href : embed ? href : "";
    const playback = source ? {
      type: "file",
      url: source
    } : embed ? {
      type: "embed",
      url: embed
    } : null;
    return {
      href: validPost || source,
      title: title,
      poster: poster,
      playback: playback
    };
  }
  globalThis.CoachVideoLinks = Object.freeze({
    video: video,
    profile: profile
  });
})();
