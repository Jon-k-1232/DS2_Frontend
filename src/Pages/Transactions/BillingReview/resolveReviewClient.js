const nameKey = name => name?.trim().toLowerCase();

export const suggestedClientName = entry =>
   [entry?.suggested_customer_display_name, entry?.suggested_customer_display].find(name => name?.trim()) || null;

const parsePayload = payload => {
   try {
      return typeof payload === 'string' ? JSON.parse(payload) : payload || null;
   } catch (_) {
      return null;
   }
};

const asList = value => (Array.isArray(value) ? value : []);

// A legacy ambiguous hold names its candidates but may give no IDs.
// Each candidate is a name, an ID, or both, from the row or its ai_payload.
function heldCandidates(entry) {
   const payloadCandidates = asList(parsePayload(entry?.ai_payload)?.customer?.candidates);
   const listed = [...asList(entry?.candidate_names), ...asList(entry?.candidate_customer_names), ...payloadCandidates];
   return listed
      .map(c => (typeof c === 'string' ? { name: c } : { name: c?.display_name ?? c?.name, id: c?.customer_id ?? c?.id }))
      .map(c => ({ name: c.name?.trim() || null, id: c.id == null || c.id === '' ? null : c.id }))
      .filter(c => c.name || c.id != null);
}

// Every client the row could mean, as { name, id } (id null when only the name is known).
// A name that several directory clients share yields one item per ID.
export function ambiguousClientCandidates(entry, customers, clientMatch) {
   const items = new Map();
   const add = (name, id) => {
      const key = JSON.stringify([nameKey(name), id == null ? null : String(id)]);
      if (!items.has(key)) items.set(key, { name, id });
   };
   for (const c of clientMatch?.candidates || []) add(c.display_name, c.customer_id);
   for (const { name, id } of heldCandidates(entry)) {
      if (id != null) {
         const row = customers.find(c => String(c.customer_id) === String(id));
         add(name || row?.display_name || null, id);
         continue;
      }
      const rows = customers.filter(c => c.customer_id != null && c.customer_id !== '' && nameKey(c.display_name) === nameKey(name));
      if (rows.length === 0) add(name, null);
      for (const row of rows) add(row.display_name, row.customer_id);
   }
   // A name-only item is redundant once the same name has resolved to an ID.
   const all = Array.from(items.values());
   return all.filter(c => c.id != null || !all.some(o => o.id != null && nameKey(o.name) === nameKey(c.name)));
}

export const isAmbiguousHold = entry => entry?.hold_reason === 'ambiguous_customer_match';

// Search every spelling that directoryMatches can use, plus names the hold gives without an ID.
export function reviewLookupNames(entry) {
   const names = new Map();
   const candidateNames = heldCandidates(entry).filter(c => c.id == null).map(c => c.name);
   for (const name of [...directoryNames(entry).map(([name]) => name), ...candidateNames]) {
      if (nameKey(name) && !names.has(nameKey(name))) names.set(nameKey(name), name.trim());
   }
   return Array.from(names.values());
}

// Resolve explicit IDs to directory rows so those clients are also available in the form.
export function reviewLookupIds(entry) {
   const ids = new Map();
   for (const id of [entry?.suggested_customer_id, ...heldCandidates(entry).map(c => c.id)]) {
      if (id != null && id !== '' && !ids.has(String(id))) ids.set(String(id), id);
   }
   return Array.from(ids.values());
}

function directoryNames(entry) {
   const firstLast = [entry?.first_name, entry?.last_name].filter(Boolean).join(' ');
   const lastFirst = entry?.first_name && entry?.last_name && `${entry.last_name}, ${entry.first_name}`;
   return [[entry?.company_name, 'tracker'], [firstLast, 'tracker'], [lastFirst, 'tracker'], [suggestedClientName(entry), 'ai']];
}

// The first tracker name, else AI name, that exactly matches directory clients, one client per ID.
function directoryMatches(entry, customers) {
   for (const [name, source] of directoryNames(entry)) {
      const key = nameKey(name);
      if (!key) continue;
      const matches = new Map();
      for (const customer of customers) {
         const id = customer.customer_id;
         if (id == null || id === '' || nameKey(customer.display_name) !== key) continue;
         if (!matches.has(String(id))) matches.set(String(id), customer);
      }
      if (matches.size) return { source, matches: Array.from(matches.values()) };
   }
   return null;
}

export function resolveReviewClient(entry, customers, lookupIncomplete = false) {
   const found = directoryMatches(entry, customers);
   const candidates = found && { candidateIds: found.matches.map(c => c.customer_id), candidates: found.matches };

   // The hold requires a choice, so no client is selected for the reviewer, whatever else matches.
   // The clients sharing the tracker name are still reported, to be listed with the hold's own candidates.
   if (isAmbiguousHold(entry)) return { customer: null, source: 'none', ambiguous: true, ...candidates };

   if (lookupIncomplete) return { customer: null, source: 'none', ...candidates };

   // A tracker name shared by several clients needs a choice before any suggestion can stand in for it.
   if (found?.source === 'tracker' && found.matches.length > 1) return { customer: null, source: 'none', ...candidates };

   const byId = entry?.suggested_customer_id && customers.find(c => String(c.customer_id) === String(entry.suggested_customer_id));
   if (byId) return { customer: byId, source: 'ai' };

   if (found?.matches.length === 1) return { customer: found.matches[0], source: found.source };
   if (found) return { customer: null, source: 'none', ...candidates };
   return { customer: null, source: 'none' };
}
