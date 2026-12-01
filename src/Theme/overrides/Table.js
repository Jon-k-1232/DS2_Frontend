// Numbers line up by digit, and headers that stay in view are opaque.
export default function Table(theme) {
  return {
    MuiTableCell: {
      styleOverrides: {
        alignRight: { fontVariantNumeric: "tabular-nums" },
        stickyHeader: {
          backgroundColor: theme.palette.grey[100],
          fontWeight: 600,
        },
      },
    },
    MuiDataGrid: {
      // The compact density draws rows and headers at 0.7 of these heights: 39px.
      defaultProps: { density: "compact", rowHeight: 56, columnHeaderHeight: 56 },
      styleOverrides: {
        root: {
          backgroundColor: theme.palette.background.paper,
          "& .MuiDataGrid-columnHeaders": {
            backgroundColor: theme.palette.grey[100],
          },
          "& .MuiDataGrid-columnHeaderTitle": { fontWeight: 600 },
          "& .MuiDataGrid-cell--textRight": {
            fontVariantNumeric: "tabular-nums",
          },
        },
      },
    },
  };
}
