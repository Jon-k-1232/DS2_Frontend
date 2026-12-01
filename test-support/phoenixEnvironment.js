// The jsdom test environment in America/Phoenix, for a suite that checks dates west of UTC.
// The zone is set before the environment is built and restored for the worker's next suite.
const jsdomEnvironment = require('jest-environment-jsdom');

const JsdomEnvironment = jsdomEnvironment.default || jsdomEnvironment;

module.exports = class PhoenixEnvironment extends JsdomEnvironment {
   constructor(...args) {
      const previous = process.env.TZ;
      process.env.TZ = 'America/Phoenix';
      super(...args);
      this.previousTimezone = previous;
   }

   async teardown() {
      await super.teardown();
      if (this.previousTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = this.previousTimezone;
   }
};
