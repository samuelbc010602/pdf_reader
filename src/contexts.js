// React contexts shared across the app. Kept in their own tiny module so
// components can import them without pulling in App.jsx (and with it the
// whole editor) — App is code-split and loaded on demand.
//
// The document state is split by how often it changes, so a component only
// re-renders for what it actually reads:
//   DocFileContext     — the open document (uploadedFile, fileName, fileType, newPdf)
//   DocActionsContext  — setters and the current-file getter; never changes
//   DocCommandsContext — one-shot viewer commands (print, export, …); only the
//                        PDF viewer reads these
import { createContext } from "react";

export const DocFileContext = createContext(null);
export const DocActionsContext = createContext(null);
export const DocCommandsContext = createContext(null);

export const AuthContext = createContext(null);
export const NavigationContext = createContext(null);
