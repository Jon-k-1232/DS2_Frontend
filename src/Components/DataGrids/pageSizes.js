// Shared page sizes for grids and paged tables.
export const DEFAULT_PAGE_SIZE = 25;
export const PAGE_SIZE_OPTIONS = [25, 50, 100];

export const pageSizeOptionsWith = (...sizes) => {
   // MUI Community DataGrid supports at most 100 rows per page.
   const supportedSizes = sizes.filter(size => Number.isInteger(size) && size > 0 && size <= 100);
   return [...new Set([...PAGE_SIZE_OPTIONS, ...supportedSizes])].sort((a, b) => a - b);
};
