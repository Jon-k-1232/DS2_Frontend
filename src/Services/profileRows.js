// Every record in one block of a client profile response, such as customerJobData.
// The block carries the records as a list, a grid or a tree. Returns null when it
// has none of those, so a failed read is never mistaken for "no records".
const flatten = rows => rows.flatMap(({ children, id, ...row }) => [row, ...flatten(children || [])]);

export default function profileRows(block, listKey) {
   if (Array.isArray(block?.[listKey])) return block[listKey];
   const rows = block?.grid?.rows || block?.treeGrid?.rows;
   return Array.isArray(rows) ? flatten(rows) : null;
}
