const nameKey = name => name?.trim().toLowerCase();

export const suggestedClientName = entry =>
   [entry?.suggested_customer_display_name, entry?.suggested_customer_display].find(name => name?.trim()) || null;

export function resolveReviewClient(entry, customers) {
   const byName = name => nameKey(name) && customers.find(c => nameKey(c.display_name) === nameKey(name));
   const byId = entry?.suggested_customer_id && customers.find(c => String(c.customer_id) === String(entry.suggested_customer_id));
   if (byId) return { customer: byId, source: 'ai' };

   const firstLast = [entry?.first_name, entry?.last_name].filter(Boolean).join(' ');
   const lastFirst = entry?.first_name && entry?.last_name && `${entry.last_name}, ${entry.first_name}`;
   const tracker = byName(entry?.company_name) || byName(firstLast) || byName(lastFirst);
   if (tracker) return { customer: tracker, source: 'tracker' };
   const suggested = byName(suggestedClientName(entry));
   return suggested ? { customer: suggested, source: 'ai' } : { customer: null, source: 'none' };
}
