import { fireEvent, render, screen } from '@testing-library/react';
import { DataGrid, useGridApiContext } from '@mui/x-data-grid';
import ServerExportMenu, { pageRowsToExport } from './ServerExportMenu';

// The real grid API, so spying fails if the grid has no such method.
let apiRef;
function Toolbar({ getRowsToExport, fields }) {
   apiRef = useGridApiContext();
   return <ServerExportMenu fields={fields} getRowsToExport={getRowsToExport} />;
}

const chooseRows = () => [1];

test.each([
   ['no selection', [], [2, 3]],
   ['only another page selected', [4], [2, 3]],
   ['all local selections filtered out', [1, 4], []],
   ['some local selections visible', [1, 3, 4], [3]]
])('chooses rows for page export and print with %s', (_, selection, expected) => {
   render(<DataGrid autoHeight rows={[{ id: 1, name: 'Hidden' }, { id: 2, name: 'Shown' }, { id: 3, name: 'Shown' }]}
      columns={[{ field: 'name' }]} checkboxSelection keepNonExistentRowsSelected rowSelectionModel={selection}
      filterModel={{ items: [{ field: 'name', operator: 'equals', value: 'Shown' }] }}
      slots={{ toolbar: Toolbar }} />);
   expect(pageRowsToExport({ apiRef })).toEqual(expected);
});

test.each([
   ['without a row chooser', undefined],
   ['with a row chooser', chooseRows]
])('Print calls exportDataAsPrint %s', async (_, getRowsToExport) => {
   render(<DataGrid autoHeight rows={[{ id: 1 }]} columns={[{ field: 'id' }]} slots={{ toolbar: Toolbar }} slotProps={{ toolbar: { getRowsToExport, fields: ['id'] } }} />);
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   const item = await screen.findByRole('menuitem', { name: 'Print' });
   const print = jest.spyOn(apiRef.current, 'exportDataAsPrint').mockImplementation(() => {});
   fireEvent.click(item);
   expect(print).toHaveBeenCalledTimes(1);
   expect(print).toHaveBeenCalledWith({ fields: ['id'], getRowsToExport });
});
