import { preloadViewer } from "@/components/document/pdf_editors/loaders";

// Opens a file picker. Switching away from the current document/editor (and
// asking to discard changes) is handled by document.jsx once a file is chosen.
export default function OpenFile({ setUploadedFile, setFileName, setFileType }) {
    // Download the viewer while the user picks a file.
    preloadViewer();

    const input = document.createElement("input");

    input.type = "file";
    // Only PDFs open in the viewer; Word/images go through Tools → convert.
    input.accept = ".pdf,application/pdf";

    input.onchange = (event) => {
        const file = event.target.files[0];

        if (file) {
            const fileName = file.name;
            const fileType = fileName.split(".").pop().toLowerCase();

            setUploadedFile(file);
            setFileName(fileName);
            setFileType(fileType);
        }
    };

    input.click();
}
