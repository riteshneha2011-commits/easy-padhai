"""Minimal client & safe publish workflow for Easy Padhai Admin Upload API.

Required env vars (NEVER commit keys to git or paste in chat):
  EASY_PADHAI_URL=https://ep.studytube.co.in
  ADMIN_UPLOAD_API_KEY=<your random secret set in Vercel env vars>

Recommended 2-step publish workflow:
  1. Create DRAFT lesson (published=False, notify_students=False) with exact
     duration_seconds (or decimal duration_minutes like 22.6 -> 1356s).
     Calling POST /api/admin/lessons without `id` for an existing
     (chapter_id, order_index) returns the existing row (deduplicated=True).
  2. Create DRAFT quiz (published=False) with lesson_id + 10 questions.
     Calling POST /api/admin/quizzes with an existing `id` + `questions`
     REPLACES all questions cleanly (never appends).
  3. Validate in Studio or via GET /api/admin/catalog.
  4. Publish via POST with existing `id` + `published: True` + `notify_students: False`.
     IMPORTANT: OMIT `questions` on the quiz publish call to leave existing questions untouched.
"""

import json
import os
import urllib.request

BASE_URL = os.environ.get("EASY_PADHAI_URL", "https://ep.studytube.co.in").rstrip("/")
API_KEY = os.environ["ADMIN_UPLOAD_API_KEY"]


def api_request(method: str, path: str, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def upload_mp3(local_path: str, file_name: str) -> str:
    signed = api_request(
        "POST",
        "/api/admin/upload-url",
        {"fileName": file_name, "folder": "audio", "contentType": "audio/mpeg"},
    )
    with open(local_path, "rb") as f:
        mp3_bytes = f.read()
    put_req = urllib.request.Request(
        signed["uploadUrl"],
        data=mp3_bytes,
        method="PUT",
        headers={"Content-Type": "audio/mpeg"},
    )
    with urllib.request.urlopen(put_req) as resp:
        assert 200 <= resp.status < 300, f"Upload failed: {resp.status}"
    return signed["storageRef"]


def publish_lesson(lesson_id: str, chapter_id: str, title: str, order_index: int):
    return api_request(
        "POST",
        "/api/admin/lessons",
        {
            "id": lesson_id,
            "chapter_id": chapter_id,
            "title": title,
            "order_index": order_index,
            "published": True,
            "notify_students": False,
        },
    )


def publish_quiz(quiz_id: str, chapter_id: str, title: str):
    # Omit `questions` so existing questions are preserved as-is.
    return api_request(
        "POST",
        "/api/admin/quizzes",
        {
            "id": quiz_id,
            "chapter_id": chapter_id,
            "title": title,
            "published": True,
        },
    )


if __name__ == "__main__":
    catalog = api_request("GET", "/api/admin/catalog?class=10")
    print(
        f"Loaded {len(catalog['subjects'])} subjects, "
        f"{len(catalog['chapters'])} chapters, "
        f"{len(catalog['lessons'])} lessons."
    )
