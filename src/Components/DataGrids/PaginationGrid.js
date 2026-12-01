import {presentationColumns} from './presentationColumns';
import { canonicalPath } from '../../Routes/routePaths';
import { withSentLockColumn } from './sentLockColumn';
import React, { useEffect, useMemo, useRef } from 'react';
import { Box } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import CustomToolbar from './CustomToolbar';
import getDynamicColumnWidths from './DynamicColumnSizing';
import useColumnVisibility from './useColumnVisibility';
import gridHeight from './gridHeight';
import isRowOpenKey from './rowOpenKey';

const DataGridTable = ({
   tableData,
   passedHeight,
   checkboxSelection = false,
   rowSelectionModel,
   onRowSelectionChange,
   keepNonExistentRowsSelected = false,
   rowSelectionOnly = false,
   enableSingleRowClick = false,
   setArrayOfSelectedRows,
   setSingleSelectedRow,
   routeToPass,
   arrayOfButtons = [],
   title = '',
   hideTitle = false,
   dialogSize,
   hideGridTools = false,
   paginationModel,
   onPaginationModelChange,
   pageSize,
   scrollOnPagination = false,
   useClientPagination = false,
   loading = false,
   onFilterModelChange,
   getRowId,
   sortModel,
   onSortModelChange,
   showQuickFilter = true,
   renderToolbarContent,
   renderExport,
   initiallyHiddenColumns = [],
   emptyLabel,
   // When given, only these fields are sortable, injected status columns included.
   sortableFields
}) => {
   const navigate = useNavigate();
   const { rows = [], columns = [], totalCount = 0 } = tableData;

   const scrollRef = useRef(null);

   // Scroll to bottom when pagination changes
   useEffect(() => {
      if (scrollOnPagination) {
         window.scrollTo({
            top: document.body.scrollHeight,
            behavior: 'instant'
         });
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [paginationModel]);

   const defaultGetRowId = row => row.timesheet_entry_id || row.id || `${row.user_id}-${row.timesheet_name || row.date}`;
   const deriveRowId = getRowId || defaultGetRowId;

   const handlePaginationChange = (pagination, details) => {
      if (onPaginationModelChange) {
         onPaginationModelChange(pagination, details);
      }
   };

   const isServerFiltering = !useClientPagination && typeof onFilterModelChange === 'function';

   const gridProps = {
      density: 'compact',
      // emptyLabel replaces both messages when the rows are missing for a reason, such as a failed load.
      localeText: {noRowsLabel:emptyLabel || 'No records to show for this selection.',noResultsOverlayLabel:emptyLabel || 'No records match these filters.'},
      // Toolbar must be a STABLE component reference (CustomToolbar itself),
      // not a new inline arrow function created on every render — DataGrid
      // treats a changed slot-component identity as a different component
      // type and unmounts/remounts it, which reset CustomToolbar's own
      // openDialog state (silently closing an "Add X" dialog the instant any
      // parent re-render happened, e.g. right after a successful submit
      // updated context) and lost in-progress quick-filter typing. The extra,
      // per-render data it needs still flows through — just as componentsProps
      // instead of inline props — so this is a prop-value change on a stable
      // component, which React updates in place instead of remounting.
      components: {
         Toolbar: CustomToolbar
      },
      componentsProps: {
         toolbar: {
            hideGridTools,
            showGridTools: !hideGridTools,
            arrayOfButtons,
            title,
            hideTitle,
            dialogSize,
            showQuickFilter,
            renderToolbarContent,
            renderExport
         }
      },
      checkboxSelection,
      disableRowSelectionOnClick: !checkboxSelection,
      // Controlled only when the caller holds the selection.
      ...(rowSelectionModel ? { rowSelectionModel } : {}),
      keepNonExistentRowsSelected,
      onRowSelectionModelChange: newSelection => {
         onRowSelectionChange?.(newSelection);
         if (checkboxSelection && !rowSelectionOnly) {
            const selectedRowsData = newSelection.map(id => rows.find(row => deriveRowId(row) === id));
            setArrayOfSelectedRows?.(selectedRowsData);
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
         if (enableSingleRowClick && !routeToPass) {
            setSingleSelectedRow?.(rowData.row);
         } else if (enableSingleRowClick && routeToPass) {
            // routeToPass may be a string OR a function (row) => string — the
            // function form lets callers stamp row-derived ids into the URL
            // itself (preferred over location.state so Back-navigation works).
            const resolvedRoute = typeof routeToPass === 'function' ? routeToPass(rowData.row) : routeToPass;
            navigate(canonicalPath(resolvedRoute, rowData.row), { state: { rowData: rowData.row } });
         }
      },
      paginationMode: useClientPagination ? 'client' : 'server',
      sortingMode: onSortModelChange ? 'server' : 'client',
      sortModel,
      onSortModelChange,
      filterMode: isServerFiltering ? 'server' : 'client',
      rowCount: totalCount || rows.length,
      paginationModel: useClientPagination ? null : paginationModel,
      onPaginationModelChange: useClientPagination ? null : handlePaginationChange,
      onFilterModelChange: isServerFiltering ? onFilterModelChange : null,
      getRowId: deriveRowId,
      pageSize: pageSize || 10,
      pageSizeOptions: [5, 10, 20, 25, 50, 100],
      loading
   };

   // Width measurement walks every row x column with canvas text metrics —
   // recompute only when the data actually changes, not on every render.
   // eslint-disable-next-line react-hooks/exhaustive-deps
   const dynamicColumns = useMemo(() => (rows.length && columns.length ? getDynamicColumnWidths(rows, presentationColumns(columns)) : presentationColumns(columns)), [rows, columns]);

   // Listed columns and post-June ID columns start hidden; others default to visible.
   const columnVisibility = useColumnVisibility(columns, initiallyHiddenColumns);

   const shownColumns = withSentLockColumn(dynamicColumns, rows);
   const finalColumns = sortableFields ? shownColumns.map(c => ({ ...c, sortable: sortableFields.includes(c.field) })) : shownColumns;

   const { autoHeight, sx } = gridHeight(passedHeight);

   return (
      <Box ref={scrollRef} sx={{ ...sx, width: '100%' }}>
         <DataGrid rows={rows} columns={finalColumns} autoHeight={autoHeight} {...columnVisibility} {...gridProps} />
      </Box>
   );
};

export default DataGridTable;
