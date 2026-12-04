import {gridLocaleText, presentationColumns} from './presentationColumns';
import { canonicalPath } from '../../Routes/routePaths';
import { withSentLockColumn } from './sentLockColumn';
import React, { useEffect, useMemo, useRef } from 'react';
import { Box, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import {
   DataGrid, GridFooter, GridPagination, gridFilterActiveItemsSelector, gridQuickFilterValuesSelector,
   useGridApiContext, useGridSelector
} from '@mui/x-data-grid';
import CustomToolbar from './CustomToolbar';
import getDynamicColumnWidths, { withHeaderMinWidths } from './DynamicColumnSizing';
import useColumnVisibility from './useColumnVisibility';
import gridHeight from './gridHeight';
import isRowOpenKey from './rowOpenKey';
import { DEFAULT_PAGE_SIZE, pageSizeOptionsWith } from './pageSizes';

function ServerPageFooter({ showPageSearch, showPageSort }) {
   const filters = showPageSearch ? 'Search and filters' : 'Column filters';
   const filtersAndSort = showPageSearch ? 'Search, filter and sort' : 'Column filters and sort';
   return (
      <>
         <Typography variant='caption' sx={{ px: 2 }}>
            {showPageSort ? filtersAndSort : filters} apply to the rows on this page only.
         </Typography>
         <GridFooter />
      </>
   );
}

const labelBeforePageFilters = ({ from, to, count }) => `${from}–${to} of ${count} before page filters`;

function ServerPagePagination(props) {
   const apiRef = useGridApiContext();
   const filters = useGridSelector(apiRef, gridFilterActiveItemsSelector);
   const searchTerms = useGridSelector(apiRef, gridQuickFilterValuesSelector);
   const hasPageFilter = filters.length > 0 || searchTerms?.some(Boolean);
   return <GridPagination {...props} {...(hasPageFilter && { labelDisplayedRows: labelBeforePageFilters })} />;
}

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
   hidePageScopeNote = false,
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
   sortableFields,
   // Gives every column the width its full header needs; the grid scrolls sideways when they exceed the window.
   fitHeaders = false,
   fitSentLockLabels = false,
   alwaysShowSentLock = false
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
   const filtersCurrentPage = !useClientPagination && !isServerFiltering;

   const { columnVisibility, defaultExportIds } = useColumnVisibility(columns, initiallyHiddenColumns);

   // Width measurement walks every row x column with canvas text metrics —
   // recompute only when the data actually changes, not on every render.
   // eslint-disable-next-line react-hooks/exhaustive-deps
   const dynamicColumns = useMemo(() => (rows.length && columns.length ? getDynamicColumnWidths(rows, presentationColumns(columns, rows)) : presentationColumns(columns, rows)), [rows, columns]);

   const shownColumns = withSentLockColumn(dynamicColumns, rows, { fitSentLockLabels, alwaysShowSentLock });
   const sizedColumns = fitHeaders ? withHeaderMinWidths(shownColumns) : shownColumns;
   const finalColumns = sortableFields ? sizedColumns.map(c => ({ ...c, sortable: sortableFields.includes(c.field) })) : sizedColumns;
   const showPageScopeNote = filtersCurrentPage && rows.length > 0 && !hidePageScopeNote;

   const gridProps = {
      density: 'compact',
      // emptyLabel replaces both messages when the rows are missing for a reason, such as a failed load.
      localeText: gridLocaleText(emptyLabel),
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
         Toolbar: CustomToolbar,
         ...(showPageScopeNote && { Footer: ServerPageFooter }),
         ...(filtersCurrentPage && { Pagination: ServerPagePagination })
      },
      componentsProps: {
         ...(showPageScopeNote && { footer: {
            showPageSearch: showQuickFilter && !hideGridTools,
            showPageSort: !onSortModelChange && finalColumns.some(column => column.sortable !== false)
         } }),
         toolbar: {
            defaultExportIds,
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
      // A supplied model, even null, makes MUI treat the pagination as controlled. A client grid is controlled
      // only when its caller supplies a model (so a filter reset to page 0 reaches it); otherwise it stays
      // uncontrolled so its own page and size changes work.
      ...(useClientPagination && paginationModel == null ? {} : { paginationModel, onPaginationModelChange: handlePaginationChange }),
      onFilterModelChange: isServerFiltering ? onFilterModelChange : null,
      getRowId: deriveRowId,
      // v6 reads the page size from the pagination model, not a top-level `pageSize`. A server grid's model is
      // controlled by its caller; a client grid starts with the page size this wrapper intends.
      ...(useClientPagination ? { initialState: { ...columnVisibility.initialState, pagination: { paginationModel: { pageSize: pageSize || DEFAULT_PAGE_SIZE, page: 0 } } } } : {}),
      // The shared choices, plus the size the caller or its server model is using so the current page size stays listed.
      pageSizeOptions: pageSizeOptionsWith(pageSize || (useClientPagination ? DEFAULT_PAGE_SIZE : undefined), paginationModel?.pageSize),
      loading
   };

   const { autoHeight, sx } = gridHeight(passedHeight);

   return (
      // minWidth: 0 lets the grid scroll sideways inside a flex parent instead of stretching it.
      <Box ref={scrollRef} sx={{ ...sx, width: '100%', minWidth: 0 }}>
         <DataGrid rows={rows} columns={finalColumns} autoHeight={autoHeight} {...columnVisibility} {...gridProps} />
      </Box>
   );
};

export default DataGridTable;
