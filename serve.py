# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=1.20,<2", "duckdb>=1.4,<2", "httpx", "uvicorn", "starlette"]
# ///
"""Serve the NLOG viewer and its translation-only MCP tool on loopback."""
import httpx
import uvicorn
from mcp.server.fastmcp import FastMCP
from starlette.responses import Response
from starlette.routing import Route
from starlette.staticfiles import StaticFiles

from text_to_sql import DATA, CHAT_URL, checked_sql, chat_payload

mcp = FastMCP("NLOG", stateless_http=True, json_response=True)


@mcp.tool()
async def text_to_sql(question: str) -> str:
    """Translate an English NLOG question to SQL for the viewer's DuckDB tables."""
    if not 1 <= len(question.strip()) <= 1000:
        raise ValueError("Enter a question of 1 to 1000 characters.")
    async with httpx.AsyncClient(timeout=90, trust_env=False) as client:
        response = await client.post(CHAT_URL, json=chat_payload(question))
        response.raise_for_status()
        data = response.json()["choices"][0]
        return checked_sql(data["message"]["content"], data["finish_reason"])


async def viewer_config(request):
    return Response('export const translationEndpoint = "/mcp";', media_type="text/javascript",
                    headers={"Cache-Control": "no-store"})


app = mcp.streamable_http_app()
app.routes.append(Route("/config.js", viewer_config))
app.mount("/", StaticFiles(directory=DATA.parent, html=True))

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765)
