import test from 'node:test';
import {probeBookingService} from './booking-smoke-helpers.mjs';

// Deliberately part of npm test: absent secrets and provider/service failures on
// the deployed sandbox must not disappear behind an otherwise green local suite.
test('deployed sandbox booking is configured and real availability works', {timeout:30000}, async t => {
  const result = await probeBookingService();
  t.diagnostic('Read-only sandbox check passed; ' + result.availableSlots + ' available slots in the next seven days.');
});
