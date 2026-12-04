const nameKey = name => name?.trim().toLowerCase();

export const suggestedClientName = entry =>
   [entry?.suggested_customer_display_name, entry?.suggested_customer_display].find(name => name?.trim()) || null;

export function resolveReviewClient(entry, customers) {
   const byId = entry?.suggested_customer_id && customers.find(c => String(c.customer_id) === String(entry.suggested_customer_id));
   if (byId) return { customer: byId, source: 'ai' };

   const firstLast = [entry?.first_name, entry?.last_name].filter(Boolean).join(' ');
   const lastFirst = entry?.first_name && entry?.last_name && `${entry.last_name}, ${entry.first_name}`;
   const names = [[entry?.company_name, 'tracker'], [firstLast, 'tracker'], [lastFirst, 'tracker'], [suggestedClientName(entry), 'ai']];
   for (const [name, source] of names) {
      const key = nameKey(name);
      if (!key) continue;
      const matches = new Map();
      for (const customer of customers) {
         const id = customer.customer_id;
         if (id == null || id === '' || nameKey(customer.display_name) !== key) continue;
         if (!matches.has(String(id))) matches.set(String(id), customer);
      }
      if (matches.size === 1) return { customer: matches.values().next().value, source };
      if (matches.size > 1) {
         const candidates = Array.from(matches.values());
         return { customer: null, source: 'none', candidateIds: candidates.map(c => c.customer_id), candidates };
      }
   }
   return { customer: null, source: 'none' };
}
