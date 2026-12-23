from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(__file__).parent / "frontend-shots"
OUT.mkdir(exist_ok=True)
BASE = "http://127.0.0.1:8080"


def snapshot(page, name, full=False):
    errors = []
    page.on("console", lambda m: errors.append(f"console {m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.wait_for_timeout(650)
    metrics = page.evaluate("""() => ({
      title: document.title,
      innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      text: document.body.innerText.slice(0, 500)
    })""")
    print(name, metrics, errors)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
    for name, width, height in [("landing-desktop", 1440, 1100), ("landing-tablet", 820, 1100), ("landing-mobile", 390, 844), ("landing-small", 320, 720)]:
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE + "/", wait_until="networkidle")
        snapshot(page, name)
        page.close()

    for name, url, width, height in [
        ("login-desktop", "/login.html", 1440, 1000),
        ("register-desktop", "/login.html?mode=register", 1440, 1000),
        ("login-mobile", "/login.html", 390, 844),
        ("register-mobile", "/login.html?mode=register", 390, 844),
    ]:
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE + url, wait_until="networkidle")
        snapshot(page, name)
        if name == "register-desktop":
            page.fill("#regStudentNo", "TMP20261222001")
            page.fill("#regPhone", "13900000001")
            page.fill("#regPassword", "DemoPass2026!")
            page.fill("#regConfirm", "DemoPass2026!")
            page.wait_for_timeout(250)
            snapshot(page, "register-filled-desktop")
        page.close()
    browser.close()
