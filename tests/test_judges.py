import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from juge.judges import Judge, Ollama, OpenAICompatible, parse_reason, parse_verdict


@pytest.mark.parametrize(
    ("raw", "verdict"),
    [
        ('{"winner": "first"}', "first"),
        ('{"reason": "B is wrong", "winner": "tie"}', "tie"),
        ('{"winner": "both"}', "invalid"),
        ('{"reason": "cut in the mid', "invalid"),
        ("[1]", "invalid"),
        ("", "invalid"),
    ],
)
def test_only_the_three_allowed_words_are_verdicts(raw: str, verdict: str) -> None:
    assert parse_verdict(raw) == verdict


def test_a_reason_is_kept_only_when_it_is_complete() -> None:
    assert parse_reason('{"reason": " B is wrong. ", "winner": "first"}') == "B is wrong."
    assert parse_reason('{"winner": "first"}') == ""
    assert parse_reason('{"reason": "cut in the mid') == ""


@pytest.fixture
def server() -> Iterator[tuple[str, list[dict]]]:
    seen: list[dict] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            seen.append({"path": self.path, **body})
            message = {"content": '{"winner": "second"}'}
            reply = {"message": message, "choices": [{"message": message}]}
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(reply).encode())

        def log_message(self, *_: object) -> None:
            pass

    httpd = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_port}", seen
    httpd.shutdown()


@pytest.mark.parametrize(("backend", "path"), [(Ollama, "/api/chat"), (OpenAICompatible, "/v1/chat/completions")])
def test_a_backend_sends_both_answers_in_reading_order(server, backend, path: str) -> None:
    url, seen = server
    verdict, raw = backend(url).ask(Judge("m", "v1", "SYSTEM"), "QUESTION", "ONE", "TWO")
    assert (verdict, raw) == ("second", '{"winner": "second"}')
    assert seen[0]["path"] == path
    system, user = seen[0]["messages"]
    assert system["content"] == "SYSTEM"
    assert user["content"].index("QUESTION") < user["content"].index("ONE") < user["content"].index("TWO")
