export default function Paper(theme) {
  return {
    MuiPaper: {
      defaultProps: {
        elevation: 0,
      },

      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
        // The radius `sx={{ borderRadius: 2 }}` gives. A `square` Paper stays square.
        outlined: ({ ownerState }) =>
          ownerState?.square ? {} : { borderRadius: theme.shape.borderRadius * 2 },
      },
    },
  };
}
