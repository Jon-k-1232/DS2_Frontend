import { useCallback, useMemo, useRef, useState } from 'react';
import { isIdField, wasVisibleIdColumn } from './presentationColumns';

// The model is controlled, not initial state, so that default-hidden columns also
// apply to rows that load after the grid mounts. The user's choices win.
export default function useColumnVisibility(columns, initiallyHiddenColumns = []) {
   // A string keeps the model's identity stable while the hidden fields are unchanged.
   const defaultHidden = (columns || []).filter(column => column.defaultHidden || isIdField(column.field)).map(column => column.field);
   const hidden = JSON.stringify([...new Set([...defaultHidden, ...initiallyHiddenColumns])]);
   const [choices, setChoices] = useState({});
   const columnVisibilityModel = useMemo(() => ({ ...Object.fromEntries(JSON.parse(hidden).map(field => [field, false])), ...choices }), [hidden, choices]);
   // @mui/x-data-grid 6.20.4's useGridPrintExport saves the visibility model by reference
   // and restores that same object after printing. Recover the corresponding menu choices
   // so a temporary print-only change cannot affect the fields in the next export.
   const savedChoices = useRef(new WeakMap());
   savedChoices.current.set(columnVisibilityModel, choices);
   const latest = useRef(columnVisibilityModel);
   latest.current = columnVisibilityModel;
   const onColumnVisibilityModelChange = useCallback(next => {
      const current = latest.current;
      if (next === current) return;
      if (savedChoices.current.has(next)) {
         setChoices(savedChoices.current.get(next));
         return;
      }
      // Only the columns the user switched become choices, so the other defaults still follow the data.
      // A missing field is visible: the columns menu may report "show all" as an empty model.
      const switched = Object.keys({ ...current, ...next }).filter(field => (next[field] !== false) !== (current[field] !== false));
      if (switched.length) setChoices(previous => ({ ...previous, ...Object.fromEntries(switched.map(field => [field, next[field] !== false])) }));
   }, []);
   const defaultExportIds = (columns || []).filter(column => wasVisibleIdColumn(column) &&
      !initiallyHiddenColumns.includes(column.field) && choices[column.field] === undefined).map(column => column.field);
   return { columnVisibility: { columnVisibilityModel, onColumnVisibilityModelChange }, defaultExportIds };
}
