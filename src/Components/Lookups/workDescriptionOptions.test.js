import workDescriptionOptions from './workDescriptionOptions';

test('removes duplicate IDs and duplicate names within a category, retaining a saved selection', () => {
   const row = (id, name, category) => ({general_work_description_id:id, general_work_description:name, category});
   const rows = [
      row(1, 'Quickbooks', 'Tax'), row('1', 'Quickbooks', 'Tax'), row(7, ' quickBooks ', 'Tax'),
      row(2, 'Quickbooks', 'Accounting'), row(3, 'Payroll', 'Accounting')
   ];
   expect(workDescriptionOptions()).toEqual([]);
   expect(workDescriptionOptions(rows)).toEqual([rows[0], rows[3], rows[4]]);
   expect(workDescriptionOptions(rows, '7')).toEqual([rows[2], rows[3], rows[4]]);
});
