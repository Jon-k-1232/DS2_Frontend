export default function cancelBack(navigate, fallback) {
   // BrowserRouter's index counts prior entries within the app's history.
   navigate(window.history.state?.idx > 0 ? -1 : fallback);
}
