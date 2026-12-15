"""Take screenshots of the Mizan RAG web UI using headless Chrome and CDP."""

import asyncio
import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

# Ensure UTF-8 output on Windows
sys.stdout.reconfigure(encoding="utf-8")

import websockets

CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]


def find_chrome() -> str:
    for p in CHROME_PATHS:
        if os.path.exists(p):
            return p
    raise RuntimeError("Chrome or Edge executable not found")


class CDPClient:
    def __init__(self, ws_url: str):
        self.ws_url = ws_url
        self.ws = None
        self._cur_id = 0

    async def connect(self):
        self.ws = await websockets.connect(self.ws_url, max_size=50_000_000)

    async def close(self):
        if self.ws:
            await self.ws.close()

    async def call(self, method: str, params: dict | None = None) -> dict:
        self._cur_id += 1
        msg_id = self._cur_id
        payload = {"id": msg_id, "method": method}
        if params:
            payload["params"] = params
        await self.ws.send(json.dumps(payload))
        while True:
            resp_raw = await self.ws.recv()
            resp = json.loads(resp_raw)
            if resp.get("id") == msg_id:
                if "error" in resp:
                    raise RuntimeError(f"CDP error in {method}: {resp['error']}")
                return resp.get("result", {})

    async def evaluate(self, expr: str) -> any:
        res = await self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        return res.get("result", {}).get("value")

    async def capture_screenshot(self, out_path: Path):
        res = await self.call("Page.captureScreenshot", {"format": "png"})
        data = base64.b64decode(res["data"])
        out_path.write_bytes(data)
        print(f"Captured: {out_path} ({len(data)} bytes)")


async def main():
    out_dir = Path("docs/screenshots")
    out_dir.mkdir(parents=True, exist_ok=True)

    temp_dir = tempfile.mkdtemp(prefix="chrome_shot_")
    chrome_bin = find_chrome()
    proc = subprocess.Popen([
        chrome_bin,
        "--headless=new",
        "--remote-debugging-port=9222",
        f"--user-data-dir={temp_dir}",
        "--window-size=1280,1050",
        "--hide-scrollbars",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "http://127.0.0.1:8000",
    ])

    try:
        # Wait for debugging port
        ws_url = None
        for _ in range(20):
            try:
                tabs_raw = urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=2).read()
                tabs = json.loads(tabs_raw.decode("utf-8"))
                for t in tabs:
                    if t.get("type") == "page" and "webSocketDebuggerUrl" in t:
                        ws_url = t["webSocketDebuggerUrl"]
                        break
                if ws_url:
                    break
            except Exception:
                pass
            await asyncio.sleep(0.5)

        if not ws_url:
            raise RuntimeError("Failed to obtain webSocketDebuggerUrl from Chrome")

        print("Connected to Chrome:", ws_url)
        client = CDPClient(ws_url)
        await client.connect()
        await client.call("Page.enable")
        await client.call("Runtime.enable")

        # 1. Wait for page init (stats and examples loaded)
        print("Waiting for page load...")
        for _ in range(30):
            ready = await client.evaluate(
                "Boolean(document.getElementById('index-state')?.classList.contains('ready') && document.querySelectorAll('.example').length > 0)"
            )
            if ready:
                break
            await asyncio.sleep(0.5)

        await asyncio.sleep(1.0)
        await client.capture_screenshot(out_dir / "mizan_home.png")

        # 2. Ask question: "كم عدد أيام الإجازة السنوية التي يستحقها العامل؟" with rerank enabled
        print("Asking question with citations...")
        await client.evaluate("""
            document.getElementById('rerank').checked = true;
            document.getElementById('q').value = 'كم عدد أيام الإجازة السنوية التي يستحقها العامل؟';
            document.getElementById('ask').click();
        """)

        # Wait until generation finishes (state.busy is false and answer has content)
        print("Waiting for answer generation...")
        for _ in range(60):
            status = await client.evaluate("""
                ({
                    busy: Boolean(window.state?.busy),
                    answerLen: document.getElementById('answer')?.textContent?.trim().length || 0,
                    sourcesCount: document.querySelectorAll('.source').length
                })
            """)
            if status and (not status.get("busy")) and status.get("answerLen", 0) > 30 and status.get("sourcesCount", 0) > 0:
                print("Answer completed successfully!")
                break
            await asyncio.sleep(1.0)

        # Scroll to bring query, answer and evidence cards nicely into frame
        await client.evaluate("window.scrollTo(0, 160);")
        await asyncio.sleep(1.2)
        await client.capture_screenshot(out_dir / "mizan_answer.png")

        # Reset scroll to top
        await client.evaluate("window.scrollTo(0, 0);")

        # 3. Direct Search: "عقوبة الرشوة في قانون العقوبات"
        print("Running direct search...")
        await client.evaluate("""
            document.getElementById('rerank').checked = false;
            document.getElementById('q').value = 'عقوبة الرشوة في قانون العقوبات';
            document.getElementById('find').click();
        """)

        for _ in range(60):
            status = await client.evaluate("""
                ({
                    busy: Boolean(window.state?.busy),
                    statusText: document.getElementById('status')?.textContent || '',
                    sourcesCount: document.querySelectorAll('.source').length
                })
            """)
            if status and (not status.get("busy")) and "اكتمل" in status.get("statusText", ""):
                print("Search completed successfully!")
                break
            await asyncio.sleep(0.5)

        await client.evaluate("window.scrollTo(0, 160);")
        await asyncio.sleep(1.2)
        await client.capture_screenshot(out_dir / "mizan_search.png")

        await client.close()
        print("All screenshots captured successfully!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())
