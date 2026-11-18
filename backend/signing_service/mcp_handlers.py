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
            
        

async def upload_to_mcp(pdf_path: str, prompt: str, server_script_path: str = MCP_SERVER_PATH):
    server_params = StdioServerParameters(
        command=sys.executable,  # Uses your exact Python 3.13 environment
        args=[server_script_path]
    )
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            pdf_bytes = Path(pdf_path).read_bytes()
            await session.call_tool(
                "upload_pdf_with_prompt",
                arguments={
                    "filename": Path(pdf_path).name,
                    "file_data": pdf_bytes.hex(),
                    "prompt": prompt
                }
            )

async def handle_signer_branch(pdf_path: str, prompt: str, aux_info: list | str = None):
    if aux_info != None:
        prompt = format_prompt(prompt,aux_info)
    # 1. Upload to MCP server secure vault (using MCP_SERVER_PATH)
    await upload_to_mcp(pdf_path, prompt, server_script_path=MCP_SERVER_PATH)
    
    #print("uploaded to mcp server, retrieving from ask_mcp_pdf_with_tracing")
    # 2. Retrieve from MCP, query Gemini, and trace in Langfuse
    file_id = Path(pdf_path).name
    llm_answer = await ask_mcp_pdf_with_tracing(
        server_script_path=MCP_SERVER_PATH,
        file_id=file_id
    )
    return llm_answer