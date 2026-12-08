"""
MCP stdio server that hands a working PDF to the LLM check.

The PDF is read straight from the encrypted `documents` table
(document_store.py) by its reference ("doc:<id>") and only kept in memory.
Nothing is written to disk. The prompt never passes through this server:
the client (llm_wrapper.ask_mcp_pdf_with_tracing) already has it.

Runs as a subprocess of the Celery worker. It needs DB_PASSWORD and
DOCUMENT_ENCRYPTION_KEY, which llm_wrapper passes explicitly (the MCP
client only inherits a minimal environment by default).

Never print to stdout here: stdout is the MCP protocol channel.
"""

import json
import sys
from pathlib import Path

# Make backend/ importable (document_store, database).
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mcp.server.mcpserver import MCPServer  # noqa: E402

from document_store import is_document_ref, load_pdf  # noqa: E402

mcp = MCPServer("Secure Document Server")


@mcp.tool()
def get_secure_document(document_ref: str) -> str:
    """Returns the stored PDF (hex) for a document reference ("doc:<id>")."""
    try:
        if not is_document_ref(document_ref):
            return json.dumps({"error": "Only stored documents (doc:<id>) can be read."})
        return json.dumps({"file_data": load_pdf(document_ref).hex()})
    except FileNotFoundError:
        return json.dumps({"error": f"Document {document_ref} not found."})
    except Exception as exc:
        return json.dumps({"error": f"Could not read {document_ref}: {exc}"})


if __name__ == "__main__":
    mcp.run(transport="stdio")
