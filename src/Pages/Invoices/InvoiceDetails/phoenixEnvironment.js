// Jest environment for tests that need a viewer west of UTC. A test file cannot change the zone itself,
// because its `process.env` is a copy.
const exported = require('jest-environment-jsdom');

const JSDOMEnvironment = exported.TestEnvironment || exported.default || exported;

module.exports = class PhoenixEnvironment extends JSDOMEnvironment {
   constructor(...args) {
      const previousZone = process.env.TZ;
      process.env.TZ = 'America/Phoenix';
      super(...args);
      this.previousZone = previousZone;
   }

   // Workers are reused, so the next test file gets its original zone back.
   async teardown() {
      if (this.previousZone === undefined) delete process.env.TZ;
      else process.env.TZ = this.previousZone;
      await super.teardown();
   }
};
