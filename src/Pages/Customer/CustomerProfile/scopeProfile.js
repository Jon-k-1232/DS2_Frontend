import { sameEntity } from '../../../Components/BillingEntities/EntityPicker';

const ledgerBlocks = ['customerInvoiceData', 'customerTransactionData', 'customerJobData', 'customerPaymentData', 'customerRetainerData'];

// One business's rows. A row with no billing_entity_id belongs to the account default business.
// A row of another business gives way to any of its children that belong to this one.
const businessRows = (rows, entityId, isDefault) =>
   rows.flatMap(row => {
      const children = row.children && businessRows(row.children, entityId, isDefault);
      if (!sameEntity(row, entityId, isDefault)) return children || [];
      return [children ? { ...row, children } : row];
   });

const scopeBlock = (block, entityId, isDefault) => {
   const scoped = { ...block };
   Object.entries(block).forEach(([key, value]) => {
      if (Array.isArray(value)) scoped[key] = businessRows(value, entityId, isDefault);
   });
   // Read by name: grid and treeGrid can be getters derived from a list, which a spread does not copy.
   ['grid', 'treeGrid'].forEach(key => {
      const grid = block[key];
      if (grid?.rows) scoped[key] = { ...grid, rows: businessRows(grid.rows, entityId, isDefault) };
   });
   return scoped;
};

// The loaded client profile with every ledger list, grid and tree limited to the selected business.
// The client's contact details are shared by all businesses and are left as they are.
export default function scopeProfile(profileData, entityId, isDefault) {
   if (!profileData) return profileData;
   const scoped = { ...profileData };
   ledgerBlocks.forEach(key => {
      if (profileData[key]) scoped[key] = scopeBlock(profileData[key], entityId, isDefault);
   });
   return scoped;
}
