import json
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1]
width = int(sys.argv[2])
height = int(sys.argv[3])
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
    page = browser.new_page(viewport={"width": width, "height": height})
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(500)
    print(json.dumps(page.evaluate("""() => [...document.querySelectorAll('body *')].map(e => {
      const r = e.getBoundingClientRect();
      return {tag:e.tagName, cls:String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0,60), left:Math.round(r.left), right:Math.round(r.right), w:Math.round(r.width), text:(e.childElementCount===0?e.textContent:'').trim().slice(0,30)};
    }).filter(e => e.right > innerWidth + 0.5 || e.left < -0.5).slice(0,25)"""), ensure_ascii=True, indent=2))
    browser.close()
