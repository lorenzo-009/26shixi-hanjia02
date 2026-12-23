from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(__file__).parent
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
    for name, width, height in [("desktop", 1440, 1100), ("tablet", 820, 1100), ("mobile", 390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        errors = []
        page.on("console", lambda m: errors.append(f"console {m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto("http://127.0.0.1:8080/", wait_until="networkidle")
        page.wait_for_timeout(700)
        metrics = page.evaluate("""() => ({innerWidth, scrollWidth:document.documentElement.scrollWidth, dpr:devicePixelRatio, bodyWidth:document.body.getBoundingClientRect().width, hero:document.querySelector('.hero').getBoundingClientRect().toJSON(), wide:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>[e.tagName,e.className,Math.round(e.getBoundingClientRect().right)])})""")
        print(name, metrics, errors)
        page.screenshot(path=str(OUT / f"landing-{name}-pw.png"), full_page=False)
    browser.close()
