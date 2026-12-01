import { merge } from "lodash";
import Card from "./Card";
import Lists from "./Lists";
import Paper from "./Paper";
import Table from "./Table";
import Input from "./Input";
import Button from "./Button";
import Tooltip from "./Tooltip";
import Backdrop from "./Backdrop";
import Typography from "./Typography";
import IconButton from "./IconButton";
import Autocomplete from "./Autocomplete";

export default function ComponentsOverrides(theme) {
  return merge(
    {MuiDataGrid: {defaultProps: {localeText: {noRowsLabel: 'No records to show for this selection.', noResultsOverlayLabel: 'No records match these filters.'}}}},
    Card(theme),
    Lists(theme),
    Paper(theme),
    Table(theme),
    Input(theme),
    Button(theme),
    Tooltip(theme),
    Backdrop(theme),
    Typography(theme),
    IconButton(theme),
    Autocomplete(theme)
  );
}
