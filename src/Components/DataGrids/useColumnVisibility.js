import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGridApiRef } from '@mui/x-data-grid';
import { isIdField, wasVisibleIdColumn } from './presentationColumns';

export default function useColumnVisibility(columns, initiallyHiddenColumns = []) {
   const defaultHidden = (columns || []).filter(column => column.defaultHidden || isIdField(column.field)).map(column => column.field);
   const hidden = JSON.stringify([...new Set([...defaultHidden, ...initiallyHiddenColumns])].sort());
   const defaults = useMemo(() => Object.fromEntries(JSON.parse(hidden).map(field => [field, false])), [hidden]);
   const apiRef = useGridApiRef();
   const [initialState] = useState(() => ({ columns: { columnVisibilityModel: defaults } }));
   // MUI can publish more than one change before React renders the wrapper.
   const latest = useRef(defaults);

   // MUI restores the same model object after printing. Keep its explicit choices
   // with it so print-only columns do not change the next export.
   const [savedChoices] = useState(() => new WeakMap([[defaults, {}]]));
   const [choices, setChoices] = useState(() => savedChoices.get(defaults));
   const onColumnVisibilityModelChange = useCallback(next => {
      const previous = latest.current;
      if (!savedChoices.has(next)) {
         const choices = { ...savedChoices.get(previous) };
         for (const field of Object.keys({ ...previous, ...next })) {
            const visible = next[field] !== false;
            if (visible !== (previous[field] !== false)) choices[field] = visible;
         }
         savedChoices.set(next, choices);
      }
      latest.current = next;
      setChoices(savedChoices.get(next));
   }, [savedChoices]);

   // The grid owns menu changes. Apply defaults again only when the data or
   // caller introduces different defaults, preserving previously switched fields.
   const previousDefaults = useRef(defaults);
   useLayoutEffect(() => {
      if (previousDefaults.current === defaults) return;
      previousDefaults.current = defaults;
      const choices = savedChoices.get(latest.current);
      const next = { ...defaults, ...choices };
      savedChoices.set(next, choices);
      apiRef.current?.setColumnVisibilityModel?.(next);
   }, [apiRef, defaults, savedChoices]);

   // ExpandableGrid needs the current defaults while rendering newly loaded columns.
   const columnVisibilityModel = { ...defaults, ...choices };
   const defaultExportIds = (columns || []).filter(column => wasVisibleIdColumn(column) &&
      !initiallyHiddenColumns.includes(column.field) && choices[column.field] === undefined).map(column => column.field);
   const columnVisibility = { apiRef, initialState, onColumnVisibilityModelChange };
   return { columnVisibility, columnVisibilityModel, defaultExportIds };
}
