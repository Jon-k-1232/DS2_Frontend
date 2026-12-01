import React, { useCallback } from 'react';
import { MenuItem } from '@mui/material';
import { GridToolbarExportContainer, gridFilteredSortedRowIdsSelector, useGridApiContext } from '@mui/x-data-grid';

/**
 * The selected rows among those shown, or every shown row when none of them is
 * selected. For grids that keep a selection across server pages: the grid's own
 * default would export nothing from a page without a selected row.
 */
export const pageRowsToExport = ({ apiRef }) => {
   const shown = gridFilteredSortedRowIdsSelector(apiRef);
   const selected = apiRef.current.getSelectedRows();
   const chosen = shown.filter(id => selected.has(id));
   return chosen.length ? chosen : shown;
};

/**
 * Reusable export menu that augments the MUI DataGrid toolbar.
 *
 * @param {object} props
 * @param {Function} [props.onExportAll] handler invoked with the grid apiRef when "Export All" is selected.
 * @param {boolean} [props.exportingAll] when true, disables the export-all option.
 * @param {object} [props.labels] override default menu labels.
 * @param {Function} [props.getRowsToExport] chooses the rows for "Export this page" and "Print".
 */
const ServerExportMenu = ({ onExportAll, exportingAll = false, labels, getRowsToExport }) => {
   const apiRef = useGridApiContext();
   const mergedLabels = {
      exportAll: 'Export All',
      exportFiltered: 'Export Available',
      print: 'Print',
      exporting: 'Exporting...'
   };

   if (labels) {
      Object.assign(mergedLabels, labels);
   }

   const handleExportFiltered = useCallback(() => {
      apiRef.current?.exportDataAsCsv(...(getRowsToExport ? [{ getRowsToExport }] : []));
   }, [apiRef, getRowsToExport]);

   const handlePrint = useCallback(() => {
      apiRef.current?.exportDataAsPrint(...(getRowsToExport ? [{ getRowsToExport }] : []));
   }, [apiRef, getRowsToExport]);

   return (
      <GridToolbarExportContainer>
         {onExportAll ? (
            <ExportAllMenuItem
               label={mergedLabels.exportAll}
               busyLabel={mergedLabels.exporting}
               exporting={exportingAll}
               onClick={() => onExportAll(apiRef)}
            />
         ) : null}
         <ExportFilteredMenuItem label={mergedLabels.exportFiltered} onClick={handleExportFiltered} />
         <PrintMenuItem label={mergedLabels.print} onClick={handlePrint} />
      </GridToolbarExportContainer>
   );
};

const ExportAllMenuItem = ({ hideMenu, onClick, exporting, label, busyLabel }) => {
   const handleClick = async () => {
      hideMenu?.();
      await onClick?.();
   };

   return (
      <MenuItem disabled={exporting} onClick={handleClick}>
         {exporting ? busyLabel : label}
      </MenuItem>
   );
};

const ExportFilteredMenuItem = ({ hideMenu, onClick, label }) => (
   <MenuItem
      onClick={() => {
         hideMenu?.();
         onClick?.();
      }}
   >
      {label}
   </MenuItem>
);

const PrintMenuItem = ({ hideMenu, onClick, label }) => (
   <MenuItem
      onClick={() => {
         hideMenu?.();
         onClick?.();
      }}
   >
      {label}
   </MenuItem>
);

export default ServerExportMenu;
