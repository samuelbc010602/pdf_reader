// Owns the editor's document state. Living outside App means a document
// change (opening a file, pressing Print) only re-renders the components that
// read the affected context — not App, the dashboard or the profile page.
import { useCallback, useMemo, useRef, useState } from "react";

import { DocActionsContext, DocCommandsContext, DocFileContext } from "./contexts";
import { DEV_MODE } from "@/config/devConfig";

export default function DocProvider({ children }) {
  // --------------------------------------------------
  // Open document
  // --------------------------------------------------

  const [uploadedFile, setUploadedFile] = useState(null);
  const [fileName, setFileName] = useState();
  const [fileType, setFileType] = useState();
  const [newPdf, setNewPdf] = useState(DEV_MODE);

  // --------------------------------------------------
  // Viewer commands (counters; the viewer acts on each increment)
  // --------------------------------------------------

  const [toClose, setToClose] = useState(0);
  const [toPrint, setToPrint] = useState(0);
  const [toExport, setToExport] = useState(0);
  const [toFullscreen, setToFullscreen] = useState(0);
  const [toProtect, setToProtect] = useState(0);
  const [toCapture, setToCapture] = useState(0);

  // --------------------------------------------------
  // Current PDF getter
  // --------------------------------------------------

  const currentFileGetter = useRef(null);

  const registerCurrentFileGetter = useCallback((getter) => {
    currentFileGetter.current = getter;

    return () => {
      if (currentFileGetter.current === getter) {
        currentFileGetter.current = null;
      }
    };
  }, []);

  const getCurrentFile = useCallback(async () => {
    if (!currentFileGetter.current) {
      throw new Error("PDF viewer is not available");
    }

    return await currentFileGetter.current();
  }, []);

  // --------------------------------------------------
  // Context values
  // --------------------------------------------------

  const file = useMemo(
    () => ({ uploadedFile, fileName, fileType, newPdf }),
    [uploadedFile, fileName, fileType, newPdf]
  );

  // State setters from useState are stable, so this object is created once.
  const actions = useMemo(
    () => ({
      setUploadedFile,
      setFileName,
      setFileType,
      setNewPdf,
      setToClose,
      setToPrint,
      setToExport,
      setToFullscreen,
      setToProtect,
      setToCapture,
      registerCurrentFileGetter,
      getCurrentFile,
    }),
    [registerCurrentFileGetter, getCurrentFile]
  );

  const commands = useMemo(
    () => ({ toClose, toPrint, toExport, toFullscreen, toProtect, toCapture }),
    [toClose, toPrint, toExport, toFullscreen, toProtect, toCapture]
  );

  return (
    <DocActionsContext.Provider value={actions}>
      <DocFileContext.Provider value={file}>
        <DocCommandsContext.Provider value={commands}>
          {children}
        </DocCommandsContext.Provider>
      </DocFileContext.Provider>
    </DocActionsContext.Provider>
  );
}
