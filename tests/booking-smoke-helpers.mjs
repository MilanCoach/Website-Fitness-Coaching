const required = ['NYLAS_API_KEY','NYLAS_API_REGION','NYLAS_GRANT_ID','NYLAS_CONFIGURATION_ID'];

export async function probeBookingService({origin = 'https://sandbox.milangrubor.com', request = fetch, now = Date.now(), timeout = 12000} = {}) {
  const target = new URL(origin);
  if (target.origin !== origin || target.username || target.password || target.search || target.hash) throw new Error('Use an exact booking origin.');
  const read = async path => {
    let response;
    try { response = await request(new URL(path,target),{method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout)}); }
    catch (error) { throw new Error('Live booking check could not reach ' + target.origin + new URL(path,target).pathname + ' (' + (error.cause?.code || error.name || 'network error') + '). The deployed service was not verified.'); }
    if (!response.ok) throw new Error('Live booking check: ' + new URL(path,target).pathname + ' returned HTTP ' + response.status + (response.status === 403 ? '. Access from this test network was blocked; the deployed service was not verified.' : '.'));
    try { return await response.json(); }
    catch { throw new Error('Live booking check: ' + new URL(path,target).pathname + ' did not return valid JSON.'); }
  };
  const status = await read('/api/status');
  const missing = required.filter(name => status?.checks?.[name] !== true);
  if (status?.calendar !== true || missing.length) throw new Error('Live booking check: calendar is unavailable' + (missing.length ? '; missing or invalid settings: ' + missing.join(', ') : '') + '.');
  if (status.durationMinutes !== 25) throw new Error('Live booking check: the introduction duration is not 25 minutes.');
  // A seven-day window remains valid across month/year boundaries and tests an
  // actual Nylas availability request without reserving any time or sending mail.
  const start = Math.ceil(Number(now) / 1000) * 1000, end = start + 7 * 86400000;
  const query = new URLSearchParams({start:new Date(start).toISOString(),end:new Date(end).toISOString(),timeZone:'Europe/Berlin'});
  const availability = await read('/api/availability?' + query);
  if (!Array.isArray(availability?.slots) || availability.durationMinutes !== 25 || availability.timeZone !== 'Europe/Berlin' || availability.slots.some(slot => typeof slot !== 'string' || !Number.isFinite(Date.parse(slot)) || Date.parse(slot) < start || Date.parse(slot) + 25 * 60000 > end)) throw new Error('Live booking check: availability returned an invalid booking response.');
  return {origin:target.origin,calendar:true,availableSlots:availability.slots.length,durationMinutes:25};
}
