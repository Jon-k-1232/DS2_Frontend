import { fireEvent, render, screen } from '@testing-library/react';
import { DataGrid, useGridApiContext } from '@mui/x-data-grid';
import ServerExportMenu from './ServerExportMenu';

// The real grid API, so spying fails if the grid has no such method.
let apiRef;
function Toolbar({ getRowsToExport, fields }) {
   apiRef = useGridApiContext();
   return <ServerExportMenu fields={fields} getRowsToExport={getRowsToExport} />;
}

const chooseRows = () => [1];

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
