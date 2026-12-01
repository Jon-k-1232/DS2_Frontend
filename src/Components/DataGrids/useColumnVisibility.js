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
      // The columns menu may report "show all" as an empty model: a missing field is visible.
      const complete = { ...Object.fromEntries(Object.keys(current).map(field => [field, true])), ...next };
      if (Object.keys(complete).some(field => complete[field] !== current[field])) setChoices(complete);
   }, []);
   return { columnVisibilityModel, onColumnVisibilityModelChange };
}
