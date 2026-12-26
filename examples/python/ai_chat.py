#!/usr/bin/env python3
"""Run OpenVibe.AI from Python with the client generated from the contracts (generated/python).

    OV_TOKEN=<app token: audience openvibe.ai, scope ai.app.run> python3 examples/python/ai_chat.py "Say hi"

The token is a Network app token from client credentials (OpenVibe.Examples ai-python shows how to get one).
Prints the run and exits 0; on a refusal prints its code and exits 2; when the answer never comes, comes empty or
garbled, or the service fails (5xx), even after one repeat with the same idempotency key, exits 3. Standard library
only.
"""
import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "generated", "python"))

from openvibe_contracts import OutcomeUnknown, Problem  # noqa: E402
from openvibe_contracts.ai import AiClient  # noqa: E402


def main(words):
    client = AiClient(token=lambda: os.environ["OV_TOKEN"], base_url=os.environ.get("OV_AI_URL"),
                      timeout=float(os.environ["OV_TIMEOUT"]) if os.environ.get("OV_TIMEOUT") else None)
    # One key for this question: a repeat after a lost answer gets the first run back, never a second charge.
    body = {"messages": [{"role": "user", "content": " ".join(words) or "Say hi in five words"}],
            "idempotency_key": f"example-{uuid.uuid4()}"}
    for attempt in (1, 2):
        try:
            answer = client.chat(body)
            break
        except OutcomeUnknown as e:   # also a 5xx (ServerError) and a garbled success (ContractError): the run may exist
            if attempt == 2:
                print(f"no answer: {e}", file=sys.stderr)
                return 3
        except Problem as e:
            wait = f", try again in {e.retry_after}s" if e.retry_after else ""
            print(f"refused: {e}{wait}", file=sys.stderr)
            return 2
    run = answer["run"]
    print(f"{run['id']} {run['status']}{' replayed' if answer.get('replayed') else ''}")
    if run.get("output") is not None:
        print(run["output"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
