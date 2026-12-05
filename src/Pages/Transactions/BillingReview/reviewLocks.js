// The Needs review tab unmounts when the reviewer switches tabs. Pending writes
// and confirmed inserts belong to the account's held entries across those mounts.
const accountLocks = new Map();
export function locksFor(accountID) {
   if (!accountLocks.has(accountID)) {
      accountLocks.set(accountID, { inFlight: new Map(), applied: new Map(), appliedSeq: new Map(), seq: 0, listeners: new Set() });
   }
   return accountLocks.get(accountID);
}

// One sequence orders confirmed inserts and held-list reads. A list read only
// releases the locks of inserts confirmed before that read started: a read that
// began earlier may not include the new row. The list calls this when a read starts
// and passes the number back as heldListReadSeq when that read succeeds.
export function markListReadStart(accountID) {
   const locks = locksFor(accountID);
   locks.seq += 1;
   return locks.seq;
}
