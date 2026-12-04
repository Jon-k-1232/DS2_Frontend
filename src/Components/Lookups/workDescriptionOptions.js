// Keep the saved ID when editing a description that shares its name with another record.
export default function workDescriptionOptions(rows, selectedId) {
   const ids = new Set();
   const options = new Map();
   for (const row of rows || []) {
      if (row?.general_work_description_id == null) continue;
      const id = String(row.general_work_description_id);
      if (ids.has(id)) continue;
      ids.add(id);
      const category = row.customer_job_category_id ?? row.category_id ?? row.customer_job_category ?? row.category ?? '';
      const name = (row.general_work_description || '').trim().toLowerCase();
      const key = name ? JSON.stringify([String(category).trim().toLowerCase(), name]) : id;
      if (!options.has(key) || id === String(selectedId)) options.set(key, row);
   }
   return Array.from(options.values());
}
