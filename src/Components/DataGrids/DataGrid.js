import {gridLocaleText, presentationColumns} from './presentationColumns';
import { canonicalPath } from '../../Routes/routePaths';
import { withSentLockColumn } from './sentLockColumn';
import { useMemo } from 'react';
import { Box } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import CustomToolbar from './CustomToolbar';
import getDynamicColumnWidths from './DynamicColumnSizing';
import useColumnVisibility from './useColumnVisibility';
import gridHeight from './gridHeight';
import isRowOpenKey from './rowOpenKey';
import { DEFAULT_PAGE_SIZE, pageSizeOptionsWith } from './pageSizes';

const DataGridTable = ({
   tableData,
   passedHeight,
   checkboxSelection,
   rowSelectionOnly,
   enableSingleRowClick,
   setArrayOfSelectedRows,
   setSingleSelectedRow,
   routeToPass,
   arrayOfButtons,
   title,
   hideTitle,
   dialogSize,
   hideGridTools,
   enableColumnsOnClick = [],
   pageSize = DEFAULT_PAGE_SIZE,
   onAnyCellClick,
   initiallyHiddenColumns = []
}) => {
   const navigate = useNavigate();
   const { rows, columns } = tableData;

   const matchingField = (array, field) => array.find(column => column.field === field);

   const { columnVisibility, defaultExportIds } = useColumnVisibility(columns, initiallyHiddenColumns);

   const gridProps = {
      density: 'compact',
      localeText: gridLocaleText(),
      components: {
         Toolbar: CustomToolbar
      },
      componentsProps: { toolbar: { defaultExportIds, hideGridTools, showGridTools: !hideGridTools, arrayOfButtons, title, hideTitle, dialogSize } },
      checkboxSelection: checkboxSelection,
      onRowSelectionModelChange: newSelection => {
         if (checkboxSelection && !rowSelectionOnly) {
            const selectedRowsData = newSelection.map(id => rows.find(row => row.id === id));
            setArrayOfSelectedRows(selectedRowsData);
         }
      },
      onCellKeyDown: (params, event) => {
         if (isRowOpenKey(event) && enableSingleRowClick && routeToPass) {
            event.preventDefault();
            const path = typeof routeToPass === 'function' ? routeToPass(params.row) : routeToPass;
            navigate(canonicalPath(path, params.row), {state:{rowData:params.row}});
         }
      },
      onRowClick: rowData => {
         enableSingleRowClick && !routeToPass && setSingleSelectedRow(rowData.row);
         if (enableSingleRowClick && routeToPass) {
            // routeToPass may be a string OR (row) => string — function form
            // lets callers stamp row ids into the URL itself.
            const resolvedRoute = typeof routeToPass === 'function' ? routeToPass(rowData.row) : routeToPass;
            navigate(canonicalPath(resolvedRoute, rowData.row), { state: { rowData: rowData.row } });
         }
      },
      onCellClick: (cellParams, event) => {
         if (typeof onAnyCellClick === 'function') {
            try {
               onAnyCellClick(cellParams);
            } catch (e) {
               // no-op
            }
         }
         if (!rowSelectionOnly) {
            event.stopPropagation(); // Prevent row selection on cell click
         }
         const { row, field, value } = cellParams;
         // Execute column click logic only if enableColumnsOnClick is set
         if (enableColumnsOnClick.length && matchingField(enableColumnsOnClick, field)) {
            const routeTo = matchingField(enableColumnsOnClick, field).route;
            const columnData = {
               ...row,
               columnName: field,
               columnValue: value
            };
            navigate(canonicalPath(routeTo, columnData), { state: { rowData: columnData } });
         }
      },
      // v6 reads the page size from the pagination model; a top-level `pageSize` is ignored.
      initialState: { ...columnVisibility.initialState, pagination: { paginationModel: { pageSize, page: 0 } } },
      pageSizeOptions: pageSizeOptionsWith(pageSize),
      getRowId: row => row.id,
      getCellClassName: params => (matchingField(enableColumnsOnClick, params.field) || enableSingleRowClick ? 'clickable-column' : '')
   };

   // Recompute widths only when the data changes (canvas-measures every cell).
   // eslint-disable-next-line react-hooks/exhaustive-deps
   const dynamicColumns = useMemo(() => rows && columns && getDynamicColumnWidths(rows, presentationColumns(columns, rows)),[rows, columns]);

   const { autoHeight, sx } = gridHeight(passedHeight);

   return (
      <Box
         sx={{
            ...sx,
            width: 1,
            '.MuiDataGrid-cell.clickable-column:hover': {
               cursor: 'pointer'
            }
         }}
      >
         <DataGrid rows={rows ? rows : []} columns={withSentLockColumn(columns ? dynamicColumns : [], rows || [])} autoHeight={autoHeight} {...columnVisibility} {...gridProps} />
      </Box>
   );
};

export default DataGridTable;
