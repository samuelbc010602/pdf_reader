from contextlib import closing

from config import SIGNITS_API_KEY, SIGNITS_BASE_URL
from celery_app import celery
import re

import asyncio
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp_server.llm_wrapper import *

import sys
from pathlib import Path


# Resolves from backend/tasks/utils.py -> backend/services/secure_document_mcp_server.py
MCP_SERVER_PATH = str(
    Path(__file__).resolve().parent.parent / "mcp_server" / "secure_document_mcp_server.py"
)

def format_prompt(prompt,aux_info):
    context = prompt+"\n\n Additional context: \n\n"
    return context+str(aux_info)
            
        

async def handle_signer_branch(pdf_ref: str, prompt: str, aux_info: list | str = None):
    """
    LLM review of a received PDF. pdf_ref is its document reference
    ("doc:<id>"): the MCP server reads it from the encrypted documents table,
    so the PDF is never written to disk on the way.
    """
    if aux_info != None:
        prompt = format_prompt(prompt,aux_info)

    return await ask_mcp_pdf_with_tracing(
        server_script_path=MCP_SERVER_PATH,
        file_id=pdf_ref,
        prompt=prompt,
    )
