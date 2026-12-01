// A jsdom test environment running in America/Phoenix (UTC-7, no daylight saving). The zone has to be set here:
// inside a test, `process.env` is a copy and does not move the clock.
// Use with the docblock pragma: @jest-environment ./test-support/phoenixEnvironment.js
const jsdom = require('jest-environment-jsdom');

const JSDOMEnvironment = jsdom.default || jsdom;

class PhoenixEnvironment extends JSDOMEnvironment {
   constructor(...args) {
      const previous = process.env.TZ;
      process.env.TZ = 'America/Phoenix';
      super(...args);
      this.previousTimeZone = previous;
   }

   async teardown() {
      // Assigning undefined would store the text "undefined".
      if (this.previousTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = this.previousTimeZone;
      await super.teardown();
   }
}

module.exports = PhoenixEnvironment;
