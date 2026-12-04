// A jsdom test environment running in UTC, a browser zone other than the business zone (America/Phoenix). The zone has
// to be set here: inside a test, `process.env` is a copy and does not move the clock.
// Use with the docblock pragma: @jest-environment ./test-support/utcEnvironment.js
const jsdom = require('jest-environment-jsdom');

const JSDOMEnvironment = jsdom.default || jsdom;

class UtcEnvironment extends JSDOMEnvironment {
   constructor(...args) {
      const previous = process.env.TZ;
      process.env.TZ = 'UTC';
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

module.exports = UtcEnvironment;
