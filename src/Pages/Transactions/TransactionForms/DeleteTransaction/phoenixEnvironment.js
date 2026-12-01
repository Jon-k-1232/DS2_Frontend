// A jsdom test environment west of UTC (America/Phoenix, UTC-7, no daylight saving), for the record date tests.
// Use it with a docblock naming this file's path from the project root.
const jsdom = require('jest-environment-jsdom');

const JsdomEnvironment = jsdom.default || jsdom;

class PhoenixEnvironment extends JsdomEnvironment {
   async setup() {
      // Set here, outside the test sandbox, where it changes the worker's real time zone.
      this.originalTimeZone = process.env.TZ;
      process.env.TZ = 'America/Phoenix';
      await super.setup();
   }

   async teardown() {
      await super.teardown();
      // The worker goes on to run other files in its own time zone.
      if (this.originalTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = this.originalTimeZone;
   }
}

module.exports = PhoenixEnvironment;
