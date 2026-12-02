import { canonicalPath } from '../../Routes/routePaths';
import { withSentLockColumn } from './sentLockColumn';
import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { IconButton, Box } from '@mui/material';
import CustomToolbar from './CustomToolbar';
import { filterGridByColumnName } from '../../Services/SharedFunctions';
import getDynamicColumnWidths from './DynamicColumnSizing';
import useColumnVisibility from './useColumnVisibility';
import { presentationColumns, gridLocaleText } from './presentationColumns';
import gridHeight from './gridHeight';
import isRowOpenKey from './rowOpenKey';

const ExpandableGrid = ({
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
   idField,
   expandColumn = idField,
   initiallyHiddenColumns = [],
   parentColumnName,
   displayColumnNames,
   columnOverrides,
   // Set when every row belongs to the business already named on the page.
   oneBusiness = false
}) => {
   const navigate = useNavigate();
   const [expandedRows, setExpandedRows] = useState(new Set());

   const { activeInvoices, treeGrid } = tableData || {};

   // Column filtering walks every cell of every row (children included — 44k rows
   // on the Jobs grid), so it must only re-run when the data actually changes,
   // never on expand/selection re-renders.
   const { rows, columns } = useMemo(() => {
      if (displayColumnNames && displayColumnNames.length) {
         return filterGridByColumnName(treeGrid, displayColumnNames, { oneBusiness });
      }
      // rather than write over the json object, create a new one with the filtered data
      return { rows: treeGrid.rows, columns: treeGrid.columns };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [treeGrid, displayColumnNames && displayColumnNames.join(','), oneBusiness]);

   const { columnVisibility, columnVisibilityModel, defaultExportIds } = useColumnVisibility(columns, initiallyHiddenColumns);

   const gridProps = {
      localeText: gridLocaleText(),
      density: 'compact',
      // Toolbar must stay a stable component reference (see PaginationGrid.js
      // for the full explanation) — an inline arrow function here remounts
      // CustomToolbar on every ExpandableGrid re-render, silently closing any
      // open "Add X" dialog and dropping in-progress quick-filter typing.
      components: {
         Toolbar: CustomToolbar
      },
      componentsProps: {
         toolbar: {
            defaultExportIds,
            hideGridTools,
            showGridTools: !hideGridTools,
            arrayOfButtons,
            title,
            hideTitle,
            dialogSize
         }
      },
      checkboxSelection: checkboxSelection,
      onRowSelectionModelChange: newSelection => {
         if (checkboxSelection && !rowSelectionOnly) {
            const selectedRowsData = newSelection.map(id => activeInvoices.find(row => row[idField] === id));
            setArrayOfSelectedRows(selectedRowsData);
         }
      },
      // Stops checkbox from selecting when clicking on the row, checkbox must be specifically selected
      onCellClick: (z, e) => {
         if (!rowSelectionOnly) e.stopPropagation();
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
         enableSingleRowClick && routeToPass && navigate(canonicalPath(routeToPass, rowData.row), { state: { rowData: rowData.row } });
      },
      pageSize: 25,
      getRowId: row => row[idField]
   };

   // Flatten the tree for DataGrid.  For expanded parents, sort children descending
   // by ID (most recent first) and insert them immediately below the parent.
   // Use a copy for sorting so we never mutate the shared children array on the row.
   const flattenedData = useMemo(() => {
      const flattened = [];
      rows.forEach(row => {
         flattened.push(row);
         if (expandedRows.has(row[idField]) && row.children && row.children.length > 0) {
            const sortedChildren = [...row.children].sort((a, b) => b[idField] - a[idField]);
            sortedChildren.forEach(childRow => {
               flattened.push({ ...childRow });
            });
         }
      });
      return flattened;
   }, [rows, expandedRows, idField]);

   const formattedColumns = useMemo(() => presentationColumns(columns.map(column => {
      // Keep a caller's raw expand label when it supplies a custom value formatter.
      if (column.field === expandColumn && column.valueFormatter) return { ...column, renderCell: params => params.value };
      return { ...column, ...columnOverrides?.[column.field] };
   }), rows), [columns, rows, columnOverrides, expandColumn]);

   const dynamicColumns = useMemo(() =>
      withSentLockColumn(getDynamicColumnWidths(flattenedData, formattedColumns), flattenedData),
   [formattedColumns, flattenedData]);

   const visibleColumns = dynamicColumns.filter(column => columnVisibilityModel[column.field] !== false);
   const expanderField = visibleColumns.find(column => column.field === expandColumn)?.field
      ?? visibleColumns[0]?.field;

   const handleExpandClick = (e, rowId) => {
      e.stopPropagation();
      const newExpandedRows = new Set(expandedRows);
      if (expandedRows.has(rowId)) {
         newExpandedRows.delete(rowId);
      } else {
         newExpandedRows.add(rowId);
      }
      setExpandedRows(newExpandedRows);
   };

   // Modify the columns to include the expandable icon
   const modifiedColumns = useMemo(() => dynamicColumns.map(column => {
      if (column.field === expanderField) {
         return {
            ...column,
            renderCell: params => {
               const isParent = params.row.children && params.row.children.length > 0;
               const isChild = params.row[parentColumnName] !== null && params.row[parentColumnName] !== params.row[idField];
               const rowId = params.row[idField];

               return (
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                     {isParent && (
                        <IconButton size='small' color={expandedRows.has(rowId) ? 'primary' : 'default'} aria-label={expandedRows.has(rowId) ? 'Collapse row' : 'Expand row'} aria-expanded={expandedRows.has(rowId)} onClick={e => handleExpandClick(e, rowId)}>
                           {expandedRows.has(rowId) ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                        </IconButton>
                     )}
                     <div style={{ paddingLeft: isChild ? '35px' : '0px' }}>{column.renderCell ? column.renderCell(params) : params.formattedValue ?? params.value}</div>
                  </div>
               );
            }
         };
      }
      return column;
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }), [dynamicColumns, expandedRows, idField, expanderField, parentColumnName]);

   const { autoHeight, sx } = gridHeight(passedHeight);

   return (
      <Box sx={{ ...sx, width: 1 }}>
         <DataGrid rows={flattenedData ? flattenedData : []} columns={modifiedColumns} autoHeight={autoHeight} {...columnVisibility} {...gridProps} />
      </Box>
   );
};

export default ExpandableGrid;
