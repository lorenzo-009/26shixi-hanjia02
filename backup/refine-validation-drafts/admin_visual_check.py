from pathlib import Path
import json
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "admin-shots"
OUT.mkdir(exist_ok=True)
BASE = "http://127.0.0.1:8080"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def wait_for_server():
    for _ in range(60):
        try:
            with urllib.request.urlopen(BASE + "/", timeout=2) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError("backend not ready")


def main():
    wait_for_server()
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append("pageerror: " + str(err)))
        page.on("console", lambda msg: errors.append("console: " + msg.text) if msg.type == "error" else None)
        page.on("requestfailed", lambda request: errors.append(f"requestfailed: {request.method} {request.url} {request.failure}"))
        page.goto(BASE + "/admin.html", wait_until="networkidle")
        page.wait_for_timeout(650)
        print("gate", page.locator("#adminLoginView").is_visible(), "app", page.locator("#adminApp").is_visible())
        page.screenshot(path=str(OUT / "login-desktop.png"))
        page.screenshot(path=str(OUT / "login-desktop-full.png"), full_page=True)
        page.fill("#adminUsername", "admin")
        page.fill("#adminPassword", "04170000")
        with page.expect_response(lambda response: "/api/admin/auth/login" in response.url) as response_info:
            page.click("#adminLoginSubmit")
        response = response_info.value
        print("login", response.status, response.text()[:220])
        page.wait_for_selector("#adminApp:not([hidden])", timeout=10000)
        page.wait_for_function("document.querySelector('#syncState').textContent.includes('已同步')", timeout=10000)
        page.wait_for_timeout(700)
        print("overview title", page.title(), "sync", page.locator("#syncText").inner_text())
        print("stats", [page.locator(s).inner_text() for s in ["#statTotal", "#statClasses", "#statAverage", "#statAttention"]])
        print("body dims", page.evaluate("[innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"))
        page.screenshot(path=str(OUT / "overview-desktop.png"))
        page.screenshot(path=str(OUT / "overview-desktop-full.png"), full_page=True)
        page.click('.rail-link[data-view="students"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "students-desktop.png"))
        page.screenshot(path=str(OUT / "students-desktop-full.png"), full_page=True)
        print("student rows", page.locator("#studentTableBody tr").count())
        page.click('.rail-link[data-view="insights"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "insights-desktop.png"))
        page.screenshot(path=str(OUT / "insights-desktop-full.png"), full_page=True)
        context.close()

        mobile = browser.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
        mp = mobile.new_page()
        mp.on("pageerror", lambda err: errors.append("mobile pageerror: " + str(err)))
        mp.goto(BASE + "/admin.html", wait_until="networkidle")
        mp.wait_for_timeout(650)
        mp.screenshot(path=str(OUT / "login-mobile.png"))
        mp.screenshot(path=str(OUT / "login-mobile-full.png"), full_page=True)
        mp.fill("#adminUsername", "admin")
        mp.fill("#adminPassword", "04170000")
        mp.click("#adminLoginSubmit")
        mp.wait_for_selector("#adminApp:not([hidden])", timeout=10000)
        mp.wait_for_function("document.querySelector('#syncState').textContent.includes('已同步')", timeout=10000)
        mp.wait_for_timeout(700)
        print("mobile dims overview", mp.evaluate("[innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"))
        mp.screenshot(path=str(OUT / "overview-mobile.png"))
        mp.screenshot(path=str(OUT / "overview-mobile-full.png"), full_page=True)
        mp.click('.rail-link[data-view="students"]')
        mp.wait_for_timeout(500)
        print("mobile dims students", mp.evaluate("[innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"))
        mp.screenshot(path=str(OUT / "students-mobile.png"))
        mp.screenshot(path=str(OUT / "students-mobile-full.png"), full_page=True)
        mp.click('.rail-link[data-view="insights"]')
        mp.wait_for_timeout(500)
        print("mobile dims insights", mp.evaluate("[innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"))
        mp.screenshot(path=str(OUT / "insights-mobile.png"))
        mp.screenshot(path=str(OUT / "insights-mobile-full.png"), full_page=True)
        mobile.close()
        browser.close()
    print("errors", json.dumps(errors, ensure_ascii=False))


if __name__ == "__main__":
    main()
