// Runs the local suite as if the wall clock read E2E_NOW (local time of
// TZ, e.g. "2026-12-25T00:15"): loaded with
//   E2E_NOW=2026-12-25T00:15 NODE_OPTIONS="--import ./e2e-local/fake-now.mjs" \
//     npx playwright test -c e2e-local/playwright.config.ts
// it shifts Node's Date (fixtures, date tokens) and fixtures.ts starts each
// page's clock at the same instant, so time-of-day bugs (just after
// midnight, just before) show up on demand instead of only at night.
const target = process.env.E2E_NOW ? Date.parse(process.env.E2E_NOW) : NaN;
if (!Number.isNaN(target)) {
  const RealDate = Date;
  const offset = target - RealDate.now();
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    // Playwright's page.clock stamps each install with the runner's
    // Date.now() and replays it in the browser against the browser's real
    // clock: that stamp must stay real, or every navigation would jump the
    // page's clock by the shift.
    static now() {
      const real = RealDate.now();
      return new Error().stack?.includes('server/clock.js') ? real : real + offset;
    }
  }
  globalThis.Date = ShiftedDate;
}
