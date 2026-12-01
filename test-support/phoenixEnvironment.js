<<<<<<< ours
// The jsdom test environment in America/Phoenix, for a suite that checks dates west of UTC.
// The zone is set before the environment is built and restored for the worker's next suite.
const jsdomEnvironment = require('jest-environment-jsdom');

const JsdomEnvironment = jsdomEnvironment.default || jsdomEnvironment;

module.exports = class PhoenixEnvironment extends JsdomEnvironment {
=======
// A jsdom test environment running in America/Phoenix (UTC-7, no daylight saving). The zone has to be set here:
// inside a test, `process.env` is a copy and does not move the clock.
// Use with the docblock pragma: @jest-environment ./test-support/phoenixEnvironment.js
const jsdom = require('jest-environment-jsdom');

const JSDOMEnvironment = jsdom.default || jsdom;

class PhoenixEnvironment extends JSDOMEnvironment {
>>>>>>> theirs
   constructor(...args) {
      const previous = process.env.TZ;
      process.env.TZ = 'America/Phoenix';
      super(...args);
<<<<<<< ours
      this.previousTimezone = previous;
   }

   async teardown() {
      await super.teardown();
      if (this.previousTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = this.previousTimezone;
   }
};
=======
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
>>>>>>> theirs
