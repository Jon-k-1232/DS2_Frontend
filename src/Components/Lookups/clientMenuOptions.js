// One selectable row per ID, with all known aliases and an ID when clients share a name.
export default function clientMenuOptions(rows) {
   const clients = new Map(), owners = new Map();
   for (const client of rows) {
      const id = String(client.customer_id);
      const name = client.display_name?.trim() || '';
      const key = name.toLowerCase();
      if (!clients.has(id)) clients.set(id, {client, names: new Map()});
      if (!clients.get(id).names.has(key)) clients.get(id).names.set(key, name);
      if (!owners.has(key)) owners.set(key, new Set());
      owners.get(key).add(id);
   }

   const options = new Map();
   for (const [id, {client, names}] of clients) {
      const shared = Array.from(names.keys()).some(name => owners.get(name).size > 1);
      const name = Array.from(names.values()).join(' / ');
      const detail = [client.business_name, `#${id}`].filter(Boolean).join(' · ');
      options.set(id, {client, label: shared ? `${name} (${detail})` : name});
   }
   return options;
}
