// A grid is as tall as the rows it is showing, after filters and paging. Past a limit
// the rows scroll under the column headers, so the page does not grow with them.
// The toolbar, column headers and footer take about this much of a requested height.
const FRAME = 160;
const MIN_HEIGHT = 400;
// The most room for rows when the page asks for no height: more on a tall window.
const DEFAULT_ROWS = `clamp(${MIN_HEIGHT - FRAME}px, calc(100vh - ${2 * FRAME}px), ${680 - FRAME}px)`;

// `passedHeight` is the most the whole grid should take.
const rowsLimit = passedHeight => {
   if (!passedHeight) return DEFAULT_ROWS;
   // Heights worked out from a short window must still leave room for rows.
   if (typeof passedHeight === 'number') return Math.max(MIN_HEIGHT, passedHeight) - FRAME;
   return `calc(${passedHeight} - ${FRAME}px)`;
};

export default function gridHeight(passedHeight) {
   // A percentage fills a box the page has already sized.
   if (typeof passedHeight === 'string' && passedHeight.endsWith('%')) return { autoHeight: false, sx: { height: passedHeight } };
   // The grid sets `overflow-y: hidden` inline on an auto-height scroller.
   return { autoHeight: true, sx: { '& .MuiDataGrid-virtualScroller': { maxHeight: rowsLimit(passedHeight), overflowY: 'auto !important' } } };
}
