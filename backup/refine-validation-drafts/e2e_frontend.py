import csv
import io
import json
import re
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).parent
SHOTS = HERE / "frontend-shots"
BASE = "http://127.0.0.1:8080"
STUDENT_NO = "20261222003"
PHONE = "13900009999"
PASSWORD = "DemoPass2026!"
report = []


def passed(name, **data):
    report.append({"check": name, "ok": True, **data})
    print("PASS", name, json.dumps(data, ensure_ascii=False))


def saved(page, name, full_page=False, locator=None):
    # 等入场动效结束再截图，避免定格在元素仍在位移的中间帧。
    page.wait_for_timeout(1150)
    target = SHOTS / f"{name}.png"
    (locator or page).screenshot(path=str(target), full_page=full_page)
    return str(target)


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        headless=True,
    )
    context = browser.new_context(
        viewport={"width": 1440, "height": 1100},
        device_scale_factor=1,
        locale="zh-CN",
        accept_downloads=True,
    )
    page = context.new_page()
    page.emulate_media(reduced_motion="reduce")
    console_errors, page_errors, failed_requests, http_errors = [], [], [], []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("requestfailed", lambda r: failed_requests.append(f"{r.method} {r.url}: {r.failure}"))
    page.on("response", lambda r: http_errors.append(f"{r.status} {r.request.method} {r.url}") if r.status >= 400 else None)

    # 1. Anonymous route guard and redirect message.
    page.goto(BASE + "/students.html", wait_until="domcontentloaded")
    page.wait_for_url(re.compile(r"/login\.html\?reason=expired$"), timeout=10000)
    expect(page.locator("#msg")).to_be_visible()
    assert "登录会话已结束" in page.locator("#msg").inner_text()
    assert not page.evaluate("sessionStorage.getItem('zhiyu.profile')")
    passed("未登录访问学务台会返回登录页并保留到期提示")
    console_errors.clear()
    failed_requests.clear()
    http_errors.clear()

    # 2. Landing -> login navigation and client/server validation.
    page.goto(BASE + "/", wait_until="networkidle")
    assert page.title().startswith("知屿学务")
    page.locator('.nav-actions a[href="/login.html"]').click()
    page.wait_for_url(re.compile(r"/login\.html$"))
    expect(page.locator("#authTitle")).to_have_text("欢迎回到知屿")
    page.locator("#loginSubmit").click()
    expect(page.locator("#msg")).to_contain_text("请先补全")
    assert page.locator("#loginPhone").get_attribute("aria-invalid") == "true"
    assert page.locator("#loginPassword").get_attribute("aria-invalid") == "true"
    page.fill("#loginPhone", "19900000000")
    page.fill("#loginPassword", "WrongPass2026!")
    with page.expect_response(lambda r: "/api/auth/login" in r.url):
        page.locator("#loginSubmit").click()
    expect(page.locator("#msg")).to_be_visible()
    expect(page.locator("#msg")).to_have_class(re.compile(r"\berror\b"))
    expect(page.locator("#loginSubmit")).to_be_enabled()
    assert page.url.endswith("/login.html")
    passed("登录表单空值校验与错误凭据提示正常")
    console_errors.clear()
    failed_requests.clear()
    http_errors.clear()

    # 3. Registration: mode switch, password visibility, mismatch validation, real registration.
    page.locator("#tabRegister").click()
    expect(page.locator("#registerForm")).to_be_visible()
    expect(page.locator("#loginForm")).to_be_hidden()
    assert "mode=register" in page.url
    assert page.locator("#tabRegister").get_attribute("aria-selected") == "true"
    page.fill("#regStudentNo", STUDENT_NO)
    page.fill("#regPhone", PHONE)
    page.fill("#regPassword", PASSWORD)
    page.fill("#regConfirm", "different")
    page.locator('[data-toggle-password="regPassword"]').click()
    assert page.locator("#regPassword").get_attribute("type") == "text"
    assert page.locator('[data-toggle-password="regPassword"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-toggle-password="regPassword"]').click()
    assert page.locator("#regPassword").get_attribute("type") == "password"
    assert page.locator("#regPasswordQuality").get_attribute("data-score") == "3"
    page.locator("#registerSubmit").click()
    expect(page.locator("#regConfirmError")).to_have_text("两次输入的密码不一致")
    assert page.url.endswith("?mode=register")
    page.fill("#regConfirm", PASSWORD)
    expect(page.locator("#regConfirmError")).to_have_text("")
    t0 = time.perf_counter()
    with page.expect_response(lambda r: "/api/auth/register" in r.url) as reg_response:
        page.locator("#registerSubmit").click()
    reg = reg_response.value
    reg_json = reg.json()
    assert reg.status == 200 and reg_json.get("code") == 200, reg_json
    page.wait_for_url(re.compile(r"/students\.html$"), timeout=12000)
    page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')", timeout=10000)
    registered = page.evaluate("JSON.parse(sessionStorage.getItem('zhiyu.profile'))")
    assert registered["studentNo"] == STUDENT_NO and registered["name"] == STUDENT_NO
    assert registered["score"] == 0 and registered["classId"] == 1 and registered["gender"] == 1
    assert any(c["name"] == "JSESSIONID" for c in context.cookies())
    passed("真实注册成功并写入同源会话，默认学籍值正确回读", elapsed_ms=round((time.perf_counter() - t0) * 1000), profile=registered)

    # 4. Dashboard against the real database, including a legitimate zero score.
    expect(page.locator("#profileName")).to_have_text(STUDENT_NO)
    assert f"学号 {STUDENT_NO}" in page.locator("#profileMeta").inner_text()
    assert STUDENT_NO in page.locator("#greetingName").inner_text()
    metrics = {key: page.locator("#" + key).inner_text().strip() for key in ("statTotal", "statClasses", "statAverage", "statExcellent")}
    assert metrics == {"statTotal": "3", "statClasses": "1", "statAverage": "60.2", "statExcellent": "33.3"}, metrics
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    rows = page.locator("#rosterBody tr")
    default_names = [rows.nth(i).locator(".student-name-btn").inner_text() for i in range(rows.count())]
    assert default_names == ["张三", "李四", STUDENT_NO], default_names
    temp_row = page.locator(f'#rosterBody tr:has-text("{STUDENT_NO}")')
    assert temp_row.locator(".score-number strong").inner_text() == "0"
    assert temp_row.locator(".score-number span").inner_text() == "分"
    assert "tier-needs" in temp_row.locator(".cell-score").get_attribute("class")
    assert page.locator("#distExcellentCount").inner_text() == "1"
    assert page.locator("#distGoodCount").inner_text() == "1"
    assert page.locator("#distNeedsCount").inner_text() == "1"
    assert page.locator("#distMissingCount").inner_text() == "0"
    assert page.locator("#classList .group-row").count() == 1
    assert "3 人" in page.locator("#classList").inner_text() and "60.2" in page.locator("#classList").inner_text()
    assert page.locator("#railCount").inner_text() == "3"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    passed("学务台真实读取 3 条记录：0 分保留、四指标/分布/班级统计一致", metrics=metrics, order=default_names)
    page.evaluate("scrollTo(0,0)")
    shots = {"students_desktop": saved(page, "students-desktop")}
    shots["students_desktop_full"] = saved(page, "students-desktop-full", full_page=True)

    # 5. Search, filter, zero-score tier, sort, empty state and reset.
    page.fill("#searchInput", "李四")
    expect(page.locator("#rosterBody tr")).to_have_count(1)
    expect(page.locator("#rosterBody .student-name-btn")).to_have_text("李四")
    assert "找到 1 位学生" in page.locator("#rosterSummary").inner_text()
    assert page.locator("#exportLabel").inner_text() == "导出 1 条"
    assert not page.locator("#clearFilters").is_disabled()
    page.locator("#clearFilters").click()
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    assert page.locator("#searchInput").input_value() == ""
    assert page.locator("#clearFilters").is_disabled()
    page.select_option("#genderFilter", "2")
    expect(page.locator("#rosterBody tr")).to_have_count(1)
    expect(page.locator("#rosterBody .student-name-btn")).to_have_text("李四")
    page.locator("#clearFilters").click()
    page.select_option("#scoreFilter", "needs")
    expect(page.locator("#rosterBody tr")).to_have_count(1)
    expect(page.locator("#rosterBody .student-name-btn")).to_have_text(STUDENT_NO)
    assert page.locator("#rosterBody .score-number strong").inner_text() == "0"
    assert page.locator("#distNeedsCount").inner_text() == "1"
    assert page.locator("#distNeedsPct").inner_text() == "100%"
    page.locator("#clearFilters").click()
    page.select_option("#sortSelect", "scoreAsc")
    ascending = [page.locator("#rosterBody .student-name-btn").nth(i).inner_text() for i in range(3)]
    assert ascending == [STUDENT_NO, "李四", "张三"], ascending
    page.fill("#searchInput", "没有这个同学XYZ")
    expect(page.locator("#emptyState")).to_be_visible()
    expect(page.locator("#emptyTitle")).to_have_text("没有找到匹配的学生")
    expect(page.locator("#tableShell")).to_be_hidden()
    assert page.locator("#exportBtn").is_disabled()
    assert "没有符合条件" in page.locator("#rosterSummary").inner_text()
    page.locator("#emptyReset").click()
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    assert page.locator("#sortSelect").input_value() == "default"
    passed("搜索、性别/成绩筛选、0 分归档、升序排序、空结果提示与一键清空均正确")

    # 6. CSV download from the actual UI.
    with page.expect_download() as dl_info:
        page.locator("#exportBtn").click()
    download = dl_info.value
    csv_path = SHOTS / "students-export.csv"
    download.save_as(str(csv_path))
    raw = csv_path.read_bytes()
    assert raw.startswith(b"\xef\xbb\xbf")
    content = raw.decode("utf-8-sig")
    parsed = list(csv.reader(io.StringIO(content)))
    assert parsed[0] == ["记录编号", "学号", "姓名", "性别", "班级", "联系电话", "成绩"], parsed[0]
    assert len(parsed) == 4, parsed
    exported_temp = next(r for r in parsed if r[1] == STUDENT_NO)
    assert exported_temp[6] == "0", exported_temp
    assert download.suggested_filename.startswith("知屿学务-学生名册-") and download.suggested_filename.endswith(".csv")
    assert download.failure() is None
    passed("当前筛选结果导出真实 CSV：UTF-8 BOM、中文表头、3 条数据且 0 分未丢失", filename=download.suggested_filename)

    # 7. Native detail dialog with keyboard and button close.
    page.locator("#rosterBody .student-name-btn", has_text="张三").click()
    expect(page.locator("#studentDialog")).to_be_visible()
    assert page.locator("#studentDialog").evaluate("el => el.open && el.matches(':modal')")
    assert page.locator("#dialogName").inner_text() == "张三"
    assert page.locator("#dialogScore").inner_text() == "92.5"
    assert page.locator("#dialogStudentNo").inner_text() == "20261222001"
    assert page.locator("#dialogGender").inner_text() == "男生"
    assert page.locator("#dialogClass").inner_text() == "1 班"
    assert page.locator("#dialogPhone").inner_text() == "13800000001"
    assert page.locator("#dialogLevel").inner_text() == "优秀"
    shots["students_dialog_desktop"] = saved(page, "students-dialog-desktop")
    page.keyboard.press("Escape")
    expect(page.locator("#studentDialog")).to_be_hidden()
    page.locator("#rosterBody tr", has_text=STUDENT_NO).locator(".row-open").click()
    expect(page.locator("#studentDialog")).to_be_visible()
    assert page.locator("#dialogScore").inner_text() == "0"
    assert page.locator("#dialogLevel").inner_text() == "待提升"
    page.locator("#dialogDone").click()
    expect(page.locator("#studentDialog")).to_be_hidden()
    passed("学生档案原生模态框：真实详情、0 分与等级正确、Escape 和按钮均可关闭")

    # 8. Refresh success, graceful stale-data fallback, then recovery.
    with page.expect_response(lambda r: r.url.endswith("/api/admin/students") and r.request.method == "GET") as rr:
        page.locator("#refreshBtn").click()
    assert rr.value.ok
    page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')")
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    handler = lambda route: route.fulfill(status=503, content_type="application/json", body='{"code":503,"msg":"服务暂时不可用"}')
    page.route("**/api/admin/students", handler)
    with page.expect_response(lambda r: r.url.endswith("/api/admin/students") and r.request.method == "GET"):
        page.locator("#refreshBtn").click()
    expect(page.locator("#pageNotice")).to_be_visible()
    expect(page.locator("#syncLabel")).to_have_text("显示上次同步结果")
    assert "本次同步没有完成" in page.locator("#pageNoticeText").inner_text()
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    assert not page.locator("#refreshBtn").is_disabled()
    page.unroute("**/api/admin/students", handler)
    with page.expect_response(lambda r: r.url.endswith("/api/admin/students") and r.request.method == "GET") as recovered:
        page.locator("#refreshBtn").click()
    assert recovered.value.ok
    expect(page.locator("#pageNotice")).to_be_hidden()
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    passed("手动同步成功；模拟 503 时保留上次真实数据并提示；恢复后重新同步正常")
    console_errors.clear()
    failed_requests.clear()
    http_errors.clear()

    # 9. Responsive dashboard screenshots and overflow checks.
    for name, width, height in [("tablet", 820, 1100), ("mobile", 390, 844), ("small", 320, 720)]:
        page.set_viewport_size({"width": width, "height": height})
        page.reload(wait_until="networkidle")
        page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')", timeout=10000)
        page.evaluate("scrollTo(0,0)")
        page.wait_for_timeout(350)
        dims = page.evaluate("({innerWidth, docWidth:document.documentElement.scrollWidth, bodyWidth:document.body.scrollWidth})")
        assert dims["docWidth"] <= width and dims["bodyWidth"] <= width, (name, dims)
        shots[f"students_{name}"] = saved(page, f"students-{name}")
        if name in ("mobile", "small"):
            page.locator("#roster").scroll_into_view_if_needed()
            page.wait_for_timeout(250)
            shots[f"students_{name}_roster"] = saved(page, f"students-{name}-roster")
            page.locator("#insights").scroll_into_view_if_needed()
            page.wait_for_timeout(250)
            shots[f"students_{name}_insights"] = saved(page, f"students-{name}-insights")
            page.evaluate("scrollTo(0,0)")
        passed(f"学务台响应式布局 {width}×{height} 无文档级横向溢出", dimensions=dims)
    page.set_viewport_size({"width": 390, "height": 844})
    page.reload(wait_until="networkidle")
    page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')")
    page.locator("#rosterBody tr", has_text="张三").locator(".student-name-btn").click()
    expect(page.locator("#studentDialog")).to_be_visible()
    shots["students_dialog_mobile"] = saved(page, "students-dialog-mobile")
    page.locator("#dialogClose").click()
    expect(page.locator("#studentDialog")).to_be_hidden()

    # 10. Logout invalidates the server session, then prove password login works.
    page.set_viewport_size({"width": 1440, "height": 1100})
    page.reload(wait_until="networkidle")
    page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')")
    with page.expect_response(lambda r: "/api/auth/logout" in r.url and r.request.method == "POST") as lo:
        page.locator("#logoutBtn").click()
    assert lo.value.ok, lo.value.status
    page.wait_for_url(re.compile(r"/login\.html\?reason=logout$"), timeout=10000)
    expect(page.locator("#msg")).to_contain_text("你已安全退出")
    assert not page.evaluate("sessionStorage.getItem('zhiyu.profile')")
    after_logout = context.request.get(BASE + "/api/admin/students")
    assert after_logout.status == 401, after_logout.status
    passed("退出登录会清除会话资料并使旧 Cookie 无法继续访问名册")
    page.fill("#loginPhone", PHONE)
    page.fill("#loginPassword", PASSWORD)
    with page.expect_response(lambda r: "/api/auth/login" in r.url and r.request.method == "POST") as li:
        page.locator("#loginSubmit").click()
    login_json = li.value.json()
    assert li.value.status == 200 and login_json.get("code") == 200, login_json
    page.wait_for_url(re.compile(r"/students\.html$"), timeout=10000)
    page.wait_for_function("document.querySelector('#syncLabel')?.textContent.startsWith('已同步')")
    expect(page.locator("#rosterBody tr")).to_have_count(3)
    expect(page.locator("#profileName")).to_have_text(STUDENT_NO)
    passed("使用注册的手机号和密码重新登录成功，会话恢复后仍读到 3 条真实记录")

    assert not page_errors, page_errors
    assert not console_errors, console_errors
    assert not failed_requests, failed_requests
    assert not http_errors, http_errors
    passed("主流程浏览器控制台无脚本错误、无失败网络请求")
    browser.close()

(HERE / "e2e-report.json").write_text(json.dumps({"ok": True, "checks": report, "screenshots": shots}, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"ALL {len(report)} CHECKS PASSED")
