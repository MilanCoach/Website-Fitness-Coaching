import { zoomJoinUrl } from "./nylas.js";

export function zoomMeetingId(...sources) {
  for (const source of sources) {
    const code = source?.conferencing?.details?.meeting_code;
    if (typeof code === "string" && /^\d{9,15}$/.test(code.replaceAll(" ", ""))) return code.replaceAll(" ", "");
    const url = zoomJoinUrl(source?.conferencing?.details?.url, source?.location, source?.description, typeof source === "string" ? source : "");
    if (url) {
      const match = new URL(url).pathname.match(/^\/(?:j|wc\/join)\/(\d{9,15})(?:\/|$)/);
      if (match) return match[1];
    }
  }
  return "";
}

export function createZoomCleanup({ provider, fail }) {
  const configured = env => [env.ZOOM_ACCOUNT_ID, env.ZOOM_CLIENT_ID, env.ZOOM_CLIENT_SECRET].every(value => typeof value === "string" && value.trim().length > 0);
  async function access(env) {
    if (!configured(env)) fail("zoom_credentials_missing", 503);
    let result;
    try { result = await provider("https://zoom.us/oauth/token", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${env.ZOOM_CLIENT_ID.trim()}:${env.ZOOM_CLIENT_SECRET.trim()}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "account_credentials", account_id: env.ZOOM_ACCOUNT_ID.trim() }).toString()
    }, 8000); } catch { fail("zoom_provider_unavailable", 503); }
    const { response, data } = result;
    if (response.status === 429 || response.status >= 500) fail("zoom_provider_unavailable", 503);
    if (!response.ok) fail("zoom_auth_failed", 503);
    if (typeof data?.access_token !== "string" || !data.access_token) fail("zoom_provider_unavailable", 503);
    const scopes = new Set(typeof data.scope === "string" ? data.scope.split(" ") : []);
    const canRead = ["meeting:read:meeting:admin", "meeting:read:admin", "meeting:write:admin"].some(scope => scopes.has(scope));
    const canDelete = ["meeting:delete:meeting:admin", "meeting:write:admin"].some(scope => scopes.has(scope));
    if (!canRead || !canDelete) fail("zoom_permissions_missing", 503);
    return data.access_token;
  }
  async function inspect(token, meetingId) {
    if (!/^\d{9,15}$/.test(meetingId)) fail("zoom_cleanup_pending", 503);
    const result = await provider(`https://api.zoom.us/v2/meetings/${meetingId}`, { headers: { Authorization: `Bearer ${token}` } }, 8000);
    if (result.response.status === 404 && result.data?.code === 3001) return null;
    if (!result.response.ok || String(result.data?.id) !== meetingId) fail("zoom_cleanup_pending", 503);
    // Never delete a personal or recurring room shared with other calls.
    if (result.data.type !== 2 || result.data.settings?.use_pmi === true) fail("zoom_room_not_unique", 503);
    return result.data;
  }
  async function preflight(env, meetingId) {
    const token = await access(env);
    if (meetingId) await inspect(token, meetingId);
    return token;
  }
  async function remove(env, meetingId) {
    const token = await access(env);
    if (!await inspect(token, meetingId)) return;
    const { response, data } = await provider(`https://api.zoom.us/v2/meetings/${meetingId}?schedule_for_reminder=false&cancel_meeting_reminder=false`, {
      method: "DELETE", headers: { Authorization: `Bearer ${token}` }
    }, 8000);
    if (response.status !== 204 && !(response.status === 404 && data?.code === 3001)) fail("zoom_cleanup_pending", 503);
    if (await inspect(token, meetingId)) fail("zoom_cleanup_pending", 503);
  }
  return { configured, preflight, remove };
}
