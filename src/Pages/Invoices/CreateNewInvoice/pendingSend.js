// Statement-draft sends the server has not confirmed: for each, the exact draft
// ids and Idempotency-Key, kept in the browser so it can be replayed after a
// page reload. Every request has its own storage entry (account, user, business
// and Idempotency-Key), so a tab only ever writes or removes the request it is
// working on, never another tab's. Saved before the request leaves and cleared
// only once the server answers definitively. Holds ids only (no client names or
// amounts).
const scopePrefix = (accountID, userID, entityId) => `ds2.draftSend.${accountID}.${userID}.${entityId}.`;
const storageName = (accountID, userID, entityId, key) => `${scopePrefix(accountID, userID, entityId)}${key}`;

const isRequest = r => typeof r?.key === 'string' && r.key !== ''
   && Array.isArray(r.draftIds) && r.draftIds.length > 0 && Array.isArray(r.customerIds);

const parse = value => {
   try {
      const saved = JSON.parse(value);
      return isRequest(saved) ? saved : null;
   } catch (e) {
      return null;
   }
};

// Every pending send of one business, oldest first.
export const readPendingSends = (accountID, userID, entityId) => {
   if (!entityId) return [];
   const prefix = scopePrefix(accountID, userID, entityId);
   try {
      const found = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
         const name = window.localStorage.key(i);
         if (!name?.startsWith(prefix)) continue;
         const saved = parse(window.localStorage.getItem(name));
         if (saved) found.push(saved);
      }
      return found.sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0) || a.key.localeCompare(b.key));
   } catch (e) {
      return [];
   }
};

// False when the browser refused to store it.
export const savePendingSend = (accountID, userID, entityId, request) => {
   try {
      window.localStorage.setItem(storageName(accountID, userID, entityId, request.key), JSON.stringify(request));
      return true;
   } catch (e) {
      return false;
   }
};

// A saved request is never rewritten (a check-then-write could bring back one
// another tab has just cleared); transient messages live in component state.
export const isPendingSendStillSaved = (accountID, userID, entityId, key) => {
   try {
      return window.localStorage.getItem(storageName(accountID, userID, entityId, key)) !== null;
   } catch (e) {
      return true;
   }
};

// True for a storage event that concerns this business's pending sends
// (null key = the whole storage was cleared).
export const isPendingSendEvent = (event, accountID, userID, entityId) =>
   Boolean(entityId) && (event?.key == null || String(event.key).startsWith(scopePrefix(accountID, userID, entityId)));

export const clearPendingSend = (accountID, userID, entityId, key) => {
   try {
      window.localStorage.removeItem(storageName(accountID, userID, entityId, key));
   } catch (e) {
      // Left in place: replaying a resolved request returns the same results.
   }
};
