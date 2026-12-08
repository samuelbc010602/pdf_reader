
import os
import sys
import json
import asyncio
from typing import Literal

from dotenv import load_dotenv
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from langfuse import get_client
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp_server.rag import rag_with_report, describe_selection


load_dotenv()


# ---------------------------------------------------------
# Configuration
# ---------------------------------------------------------

# Langfuse tracing sends the prompt and the model's answer (which can quote
# the contract) to Langfuse, an extra sub-processor. Off unless
# LANGFUSE_TRACING_ENABLED=true is set explicitly.
os.environ.setdefault("LANGFUSE_TRACING_ENABLED", "false")
langfuse = get_client()

GEMINI_TIMEOUT_SECONDS = 30

GEMINI_MODELS = [
    "gemini-3-flash-preview",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
]

def _make_gemini_client():
    """
    GEMINI_USE_VERTEX=true: Gemini on Google Cloud Vertex AI in an EU region
    (customer data is not used for training, covered by the Google Cloud DPA).
    Needs GOOGLE_CLOUD_PROJECT, optionally GOOGLE_CLOUD_LOCATION (default
    europe-west1), and a service account (GOOGLE_APPLICATION_CREDENTIALS).

    Otherwise: the Gemini API with GEMINI_API_KEY. Use a paid (billing
    enabled) key in production; the free tier may use inputs for training.
    """
    if os.getenv("GEMINI_USE_VERTEX", "false").lower() == "true":
        return genai.Client(
            vertexai=True,
            project=os.environ["GOOGLE_CLOUD_PROJECT"],
            location=os.getenv("GOOGLE_CLOUD_LOCATION", "europe-west1"),
            http_options=types.HttpOptions(timeout=GEMINI_TIMEOUT_SECONDS * 1000),
        )
    return genai.Client(
        api_key=os.getenv("GEMINI_API_KEY"),
        http_options=types.HttpOptions(
            api_version="v1beta",
            timeout=GEMINI_TIMEOUT_SECONDS * 1000,
        )
    )


client = _make_gemini_client()


# ---------------------------------------------------------
# Structured output
# ---------------------------------------------------------

class SignerDecision(BaseModel):
    status: Literal["continue", "stop"] = Field(
        description="Must be either 'continue' or 'stop' based on document analysis."
    )

    output: str = Field(
        description="The actual response text or reasoning from the prompt."
    )


# ---------------------------------------------------------
# Error handling
# ---------------------------------------------------------

def is_retryable_model_error(exc: Exception) -> bool:
    """
    Determines whether trying another Gemini model is worthwhile.
    """

    status_code = (
        getattr(exc, "code", None)
        or getattr(exc, "status_code", None)
    )

    message = str(exc).lower()

    retryable_codes = {
        404, 429, 500, 502, 503, 504
    }

    if status_code in retryable_codes:
        return True

    retryable_messages = [
        "model not found",
        "model is not found",
        "model is unavailable",
        "model not available",
        "model is overloaded",
        "model overloaded",
        "resource exhausted",
        "temporarily unavailable",
        "service unavailable",
        "capacity exhausted",
    ]

    if any(term in message for term in retryable_messages):
        return True

    if status_code == 403 and "model" in message:
        return True

    return False


# ---------------------------------------------------------
# Gemini generation with fallback
# ---------------------------------------------------------

async def generate_with_fallback(contents, config, file_id, prompt):
    """
    Attempts Gemini models in order.

    If a model times out or is unavailable, the next model
    is attempted automatically.
    """

    errors = []

    for model in GEMINI_MODELS:

        print(f"Attempting Gemini model: {model}")

        try:

            with langfuse.start_as_current_observation(
                as_type="generation",
                name=f"gemini_mcp_generation_{model}",
                model=model,
                input={
                    "file_id": file_id,
                    "prompt": prompt,
                }
            ) as generation:

                # Run the synchronous Gemini request in a thread
                # so the async MCP workflow is not blocked.
                response = await asyncio.wait_for(
                    asyncio.to_thread(
                        client.models.generate_content,
                        model=model,
                        contents=contents,
                        config=config,
                    ),
                    timeout=GEMINI_TIMEOUT_SECONDS,
                )

                if not response.text:
                    raise ValueError(
                        f"{model} returned an empty response."
                    )

                # Parse structured JSON.
                result_dict = json.loads(response.text)

                usage = response.usage_metadata

                generation.update(
                    output=result_dict,
                    usage_details={
                        "input": (
                            usage.prompt_token_count
                            if usage else 0
                        ),
                        "output": (
                            usage.candidates_token_count
                            if usage else 0
                        ),
                    },
                    metadata={
                        "file_id": file_id,
                        "model": model,
                    }
                )

            print(
                f"Successfully generated response using {model}"
            )

            langfuse.flush()

            return result_dict

        except asyncio.TimeoutError:

            error_message = (
                f"{model} timed out after "
                f"{GEMINI_TIMEOUT_SECONDS} seconds."
            )

            errors.append(error_message)

            print(error_message)
            print("Trying next Gemini model...")

            continue

        except Exception as exc:

            error_message = f"{model}: {exc}"

            errors.append(error_message)

            print(f"Gemini model {model} failed: {exc}")

            if not is_retryable_model_error(exc):
                langfuse.flush()
                raise

            print("Trying next Gemini model...")

    # All models failed.
    langfuse.flush()

    raise RuntimeError(
        "All Gemini models failed.\n"
        + "\n".join(errors)
    )


# ---------------------------------------------------------
# MCP PDF analysis
# ---------------------------------------------------------

# Environment for the MCP server subprocess: the MCP client only inherits a
# minimal set of variables, but the server reads the encrypted PDF from
# PostgreSQL, so it needs these too.
MCP_SERVER_ENV_VARS = (
    "DB_PASSWORD", "DB_HOST", "DB_PORT", "DB_USER", "DB_NAME", "DB_OPTIONS",
    "DOCUMENT_ENCRYPTION_KEY",
)


def mcp_server_env() -> dict:
    from mcp.client.stdio import get_default_environment

    env = get_default_environment()
    for key in MCP_SERVER_ENV_VARS:
        if os.getenv(key):
            env[key] = os.environ[key]
    return env


async def ask_mcp_pdf_with_tracing(
    server_script_path: str,
    file_id: str,
    prompt: str,
) -> dict:
    """
    file_id: document reference ("doc:<id>") of the PDF to check; the MCP
    server loads it from the database. prompt: the signing instructions.
    """
    #TODO: improve the sys_prompt to clarify the part of the queue we currently evaluate, the llm should reject at the first, if the prompt fx asks all signers to sign, since after the first signer there will only be one signer on the paper
    #TODO: look into improving the rag such that it finds what is relevant with regards to the prompt, but also what is relevant to check with regards to verifying if the specific signer we look at in the queue has delievered on their part of the requirements specified in the llm prompt
    sys_prompt = """
    Evaluate the following prompt and check against the signed paper,
    and check if the signature matches the requirements in the prompt.

    Respond with a status:
    - 'stop' if the requirements aren't matched.
    - 'continue' if the requirements in the prompt are matched.

    Also respond with a short description of your choice.
    """

    server_params = StdioServerParameters(
        command=sys.executable,
        args=[server_script_path],
        env=mcp_server_env(),
    )

    async with stdio_client(server_params) as (read, write):

        async with ClientSession(read, write) as session:

            await session.initialize()

            # 1. Retrieve the PDF from MCP (read from the database, in memory).
            tool_result = await session.call_tool(
                "get_secure_document",
                arguments={"document_ref": file_id}
            )

            data = json.loads(tool_result.content[0].text)

            if "error" in data:
                raise ValueError(data["error"])

            pdf_bytes = bytes.fromhex(data["file_data"])

            # 2. RAG: keep only the pages relevant to the instructions
            #    (rules documented in mcp_server/rag.py).
            try:
                pdf_bytes, selection = rag_with_report(pdf_bytes, prompt)
                print(
                    f"RAG kept pages "
                    f"{[p['page'] for p in selection['kept']]} "
                    f"of {selection['total_pages']}",
                    flush=True,
                )
                selection_note = describe_selection(selection)
            except Exception as exc:
                # Never block the signing check on retrieval problems.
                print(f"RAG failed, sending the full PDF: {exc}", flush=True)
                selection, selection_note = None, ""

            # 3. Prepare Gemini input.
            contents = [
                types.Part.from_bytes(
                    data=pdf_bytes,
                    mime_type="application/pdf"
                ),
                sys_prompt + "\n" + selection_note + "\n\n" + prompt,
            ]

            config = types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=SignerDecision,
            )

            # 4. Generate response with automatic model fallback.
            result_dict = await generate_with_fallback(
                contents=contents,
                config=config,
                file_id=file_id,
                prompt=prompt,
            )

            return result_dict
