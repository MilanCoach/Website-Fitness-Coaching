import test from "node:test";

import assert from "node:assert/strict";

import "../assets/video-links.js";

const links = globalThis.CoachVideoLinks;

const base = "https://coaching.example/";

test("public YouTube and TikTok links produce players without account credentials", () => {
  for (const url of [ "https://youtu.be/M7lc1UVf-VE", "https://www.youtube.com/watch?v=M7lc1UVf-VE", "https://www.youtube.com/shorts/M7lc1UVf-VE" ]) {
    const result = links.video("youtube", {
      url: url
    }, base);
    assert.equal(new URL(result.playback.url).hostname, "www.youtube-nocookie.com");
    assert.match(result.playback.url, /\/embed\/M7lc1UVf-VE\?/);
  }
  const tiktok = links.video("tiktok", {
    url: "https://www.tiktok.com/@example/video/6718335390845095173"
  }, base);
  assert.equal(tiktok.playback.url, "https://www.tiktok.com/player/v1/6718335390845095173?autoplay=1&rel=0");
});

test("Instagram Reels always remain external links", () => {
  const result = links.video("instagram", {
    url: "https://www.instagram.com/reel/example_123/",
    source: "assets/private-video.mp4"
  }, base);
  assert.equal(result.href, "https://www.instagram.com/reel/example_123/");
  assert.equal(result.playback, null);
  assert.equal(links.video("instagram", {
    url: "https://www.instagram.com/accounts/login/"
  }, base).href, "");
});

test("unsafe URLs and lookalike domains cannot become social links or players", () => {
  for (const url of [ "javascript:alert(1)", "https://www.youtube.com.evil.example/watch?v=M7lc1UVf-VE", "http://www.youtube.com/watch?v=M7lc1UVf-VE", "https://user:password@www.youtube.com/watch?v=M7lc1UVf-VE" ]) {
    const result = links.video("youtube", {
      url: url
    }, base);
    assert.equal(result.href, "");
    assert.equal(result.playback, null);
  }
  assert.equal(links.video("tiktok", {
    url: "https://www.tiktok.com/@example"
  }, base).href, "");
});

test("posters and original video files load only from the website's own origin", () => {
  const result = links.video("youtube", {
    source: "assets/video.mp4",
    poster: "assets/poster.jpg"
  }, base);
  assert.deepEqual(result.playback, {
    type: "file",
    url: base + "assets/video.mp4"
  });
  assert.equal(result.poster, base + "assets/poster.jpg");
  for (const url of [ "https://tracking.example/image.jpg", "data:image/svg+xml,test", "//tracking.example/video.mp4" ]) {
    const external = links.video("youtube", {
      source: url,
      poster: url
    }, base);
    assert.equal(external.poster, "");
    assert.equal(external.playback, null);
  }
});
