"""A judge is a model, a prompt and fixed parameters. A backend is a way to ask it."""
from __future__ import annotations

import hashlib
import json
import time
import urllib.request
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Protocol

if TYPE_CHECKING:
    from juge.cache import VerdictCache

VERDICTS = ("first", "second", "tie")


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


@dataclass(frozen=True)
class Judge:
    model: str
    prompt_name: str
    prompt: str
    temperature: float = 0

    @property
    def identity(self) -> dict[str, Any]:
        """What makes two verdicts comparable. Part of every cache key: a new prompt is a new judge."""
        return {
            "model": self.model,
            "prompt": self.prompt_name,
            "prompt_sha": sha256(self.prompt)[:16],
            "temperature": self.temperature,
        }

    @property
    def gives_reason(self) -> bool:
        return '"reason"' in self.prompt

    def schema(self) -> dict[str, Any]:
        properties: dict[str, Any] = {"winner": {"enum": list(VERDICTS)}}
        if self.gives_reason:
            properties = {"reason": {"type": "string"}, **properties}
        return {"type": "object", "properties": properties, "required": list(properties)}

    def messages(self, question: str, first: str, second: str) -> list[dict[str, str]]:
        user = f"[Question]\n{question}\n\n[First answer]\n{first}\n\n[Second answer]\n{second}"
        return [{"role": "system", "content": self.prompt}, {"role": "user", "content": user}]


def parse_verdict(raw: str) -> str:
    try:
        winner = json.loads(raw)["winner"]
    except (json.JSONDecodeError, KeyError, TypeError):
        return "invalid"
    return winner if winner in VERDICTS else "invalid"


def parse_reason(raw: str) -> str:
    """The justification, when the prompt asks for one and the model gave it in full."""
    try:
        reason = json.loads(raw).get("reason", "")
    except (json.JSONDecodeError, AttributeError):
        return ""
    return str(reason).strip()


class Backend(Protocol):
    def ask(self, judge: Judge, question: str, first: str, second: str) -> tuple[str, str]:
        """Returns the verdict and the raw text of the model."""


class MissingVerdict(LookupError):
    pass


@dataclass(frozen=True)
class Replay:
    """Reads recorded verdicts only: free, deterministic, and what CI uses."""

    cache: VerdictCache

    def ask(self, judge: Judge, question: str, first: str, second: str) -> tuple[str, str]:
        verdict = self.cache.get(judge, question, first, second)
        if verdict is None:
            raise MissingVerdict(f"no recorded verdict of {judge.model} with prompt {judge.prompt_name}: use `juge run` first")
        return verdict, ""


@dataclass(frozen=True)
class Ollama:
    url: str

    def ask(self, judge: Judge, question: str, first: str, second: str) -> tuple[str, str]:
        reply = post(
            f"{self.url}/api/chat",
            {
                "model": judge.model,
                "stream": False,
                "think": False,
                "keep_alive": "60m",
                "format": judge.schema(),
                "options": {"temperature": judge.temperature, "seed": 1, "num_ctx": 4096, "num_predict": 220},
                "messages": judge.messages(question, first, second),
            },
        )
        raw = str(reply["message"]["content"])
        return parse_verdict(raw), raw


@dataclass(frozen=True)
class OpenAICompatible:
    url: str
    api_key: str = ""

    def ask(self, judge: Judge, question: str, first: str, second: str) -> tuple[str, str]:
        schema = {"name": "verdict", "strict": True, "schema": judge.schema()}
        reply = post(
            f"{self.url}/v1/chat/completions",
            {
                "model": judge.model,
                "temperature": judge.temperature,
                "max_tokens": 220,
                "response_format": {"type": "json_schema", "json_schema": schema},
                "messages": judge.messages(question, first, second),
            },
            {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {},
        )
        raw = str(reply["choices"][0]["message"]["content"])
        return parse_verdict(raw), raw


def post(url: str, body: dict[str, Any], headers: dict[str, str] | None = None, attempts: int = 6) -> Any:
    request = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json", **(headers or {})})
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                return json.load(response)
        except OSError:
            if attempt == attempts - 1:
                raise
            time.sleep(5 * 2**attempt)
    raise AssertionError("unreachable")
