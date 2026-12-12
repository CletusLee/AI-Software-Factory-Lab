"""A deterministic model for this test network. No tool calls or forwarding."""

import asyncio
import json
import os
from time import time
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse

app = FastAPI()
counts = {"stream": 0, "sync": 0}
parts = ("Deterministic ", "offline ", "reply.")


@app.get("/health")
def health():
    return counts


@app.post("/v1/chat/completions")
async def complete(request: Request):
    if request.headers.get("Authorization") != "Bearer " + os.environ["CAP_MODEL_KEY"]:
        raise HTTPException(status_code=401)
    body = await request.json()
    if body.get("model") != "fixed-reply":
        raise HTTPException(status_code=400)
    common = {"id": "chatcmpl-" + uuid4().hex, "created": int(time()), "model": "fixed-reply"}
    if not body.get("stream"):
        counts["sync"] += 1
        message = {"role": "assistant", "content": "".join(parts)}
        return {**common, "object": "chat.completion",
                "choices": [{"index": 0, "message": message, "finish_reason": "stop"}]}

    async def chunks():
        counts["stream"] += 1
        for delta in [{"role": "assistant"}, *({"content": part} for part in parts), {}]:
            chunk = {**common, "object": "chat.completion.chunk", "choices": [
                {"index": 0, "delta": delta, "finish_reason": None if delta else "stop"}
            ]}
            yield "data: " + json.dumps(chunk) + "\n\n"
            await asyncio.sleep(0.02)
        yield "data: [DONE]\n\n"

    return StreamingResponse(chunks(), media_type="text/event-stream")
