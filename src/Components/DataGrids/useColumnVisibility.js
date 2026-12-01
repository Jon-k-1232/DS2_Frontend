import { useCallback, useMemo, useRef, useState } from 'react';
import { newIdFields } from './presentationColumns';

// The model is controlled, not initial state, so that default-hidden columns also
// apply to rows that load after the grid mounts. The user's choices win.
export default function useColumnVisibility(columns, initiallyHiddenColumns = []) {
   // A string keeps the model's identity stable while the hidden fields are unchanged.
   const unlisted = (columns || []).filter(column => column.defaultHidden).map(column => column.field);
   const hidden = JSON.stringify([...new Set([...newIdFields(columns), ...unlisted, ...initiallyHiddenColumns])]);
   const [choices, setChoices] = useState({});
   const columnVisibilityModel = useMemo(() => ({ ...Object.fromEntries(JSON.parse(hidden).map(field => [field, false])), ...choices }), [hidden, choices]);
   const latest = useRef(columnVisibilityModel);
   latest.current = columnVisibilityModel;
   const onColumnVisibilityModelChange = useCallback(next => {
      const current = latest.current;
      if (next === current) return;
      // Only the columns the user switched become choices, so the other defaults still follow the data.
      // A missing field is visible: the columns menu may report "show all" as an empty model.
      const switched = Object.keys({ ...current, ...next }).filter(field => (next[field] !== false) !== (current[field] !== false));
      if (switched.length) setChoices(previous => ({ ...previous, ...Object.fromEntries(switched.map(field => [field, next[field] !== false])) }));
   }, []);
   return { columnVisibilityModel, onColumnVisibilityModelChange };
}
