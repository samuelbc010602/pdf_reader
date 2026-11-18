import os
import json
from pathlib import Path
from mcp.server.mcpserver import MCPServer

# Initialize the MCPServer (v2.x equivalent of FastMCP)
mcp = MCPServer("Secure Document Server")

# Use an absolute path for the vault so Celery working directories never break it
BASE_DIR = Path(__file__).resolve().parent
SECURE_STORAGE_DIR = BASE_DIR / "secure_vault"
SECURE_STORAGE_DIR.mkdir(exist_ok=True)

@mcp.tool()
def upload_pdf_with_prompt(filename: str, file_data: str, prompt: str) -> str:
    """Receives hex-encoded PDF bytes and a text prompt, storing them linked together."""
    try:
        safe_filename = Path(filename).name
        pdf_path = SECURE_STORAGE_DIR / safe_filename
        prompt_path = SECURE_STORAGE_DIR / f"{safe_filename}.prompt.txt"

        pdf_path.write_bytes(bytes.fromhex(file_data))
        prompt_path.write_text(prompt, encoding="utf-8")

        return f"File '{safe_filename}' uploaded successfully."
    except Exception as e:
        return f"Error: {str(e)}"

@mcp.tool()
def get_secure_document(file_id: str) -> str:
    """Retrieves both the stored PDF (as hex) and its associated prompt."""
    try:
        safe_id = Path(file_id).name
        pdf_path = SECURE_STORAGE_DIR / safe_id
        prompt_path = SECURE_STORAGE_DIR / f"{safe_id}.prompt.txt"

        if not pdf_path.exists():
            return json.dumps({"error": f"File {file_id} not found."})

        return json.dumps({
            "file_data": pdf_path.read_bytes().hex(),
            "prompt": prompt_path.read_text(encoding="utf-8") if prompt_path.exists() else ""
        })
    except Exception as e:
        return json.dumps({"error": str(e)})

if __name__ == "__main__":
    mcp.run(transport="stdio")