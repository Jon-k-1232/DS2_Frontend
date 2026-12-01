export const normalizeName = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

export default function resolveEmployee(entry, activeUsers = []) {
   if (entry?.matched_user_id != null && entry.matched_user_id !== '') {
      const user = activeUsers.find(u => String(u.user_id) === String(entry.matched_user_id));
      return { userId: user?.user_id ?? entry.matched_user_id, displayName: user?.display_name, source: user ? 'ai' : 'none' };
   }

   const name = normalizeName(entry?.employee_name);
   if (!name) return null;

   let match = null;
   for (const user of activeUsers) {
      if (user.user_id == null || user.user_id === '' || normalizeName(user.display_name) !== name) continue;
      if (match && String(match.user_id) !== String(user.user_id)) return null;
      match = user;
   }
   return match && { userId: match.user_id, displayName: match.display_name, source: 'tracker' };
}
