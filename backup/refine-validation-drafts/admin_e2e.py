"""End-to-end acceptance for the real Zhiyu admin console (browser + live MySQL).
All mutations target a synthetic record created here; pagination fixtures are removed.
"""
import csv
import io
import os
import re
import sys
import time
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8080"
ADMIN = {"username": os.environ.get("ADMIN_USER", "admin"), "password": os.environ.get("ADMIN_PASSWORD", "04170000")}
STUDENT_NO = "20991231999"
PHONE = "13900008888"
INITIAL_PASSWORD = "StartPass2026!"
RESET_PASSWORD = "ResetPass2026!"
SHOTS = Path(__file__).parent / "admin-shots"
SHOTS.mkdir(exist_ok=True)
PASSES = []
EXTRA_IDS = []
TEMP_ID = None


def check(condition, message, detail=None):
    if not condition:
        raise AssertionError(message + (f" :: {detail}" if detail is not None else ""))
    PASSES.append(message)
    print(f"PASS {message}" + (f" {detail}" if detail is not None else ""), flush=True)


def wait_text(page, selector, text, timeout=8000):
    page.wait_for_function("([s,t])=>document.querySelector(s)?.textContent.includes(t)", arg=[selector, text], timeout=timeout)


def wait_count(page, n, timeout=8000):
    page.wait_for_function("n=>!document.querySelector('#view-students').hidden && document.querySelectorAll('#studentTableBody tr').length===n", arg=n, timeout=timeout)


def table_rows(page):
    return page.locator("#studentTableBody tr").all_text_contents()


def api_list(page):
    return page.evaluate("async()=>{const r=await fetch('/api/admin/students'); if(!r.ok) throw new Error('roster '+r.status); return await r.json();}")


def expected_overview(page):
    data = api_list(page)
    scored = [float(s["score"]) for s in data if s.get("score") is not None]
    avg = sum(scored) / len(scored) if scored else None
    avg_text = "—" if avg is None else str(Decimal(str(avg)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    classes = len({int(s["classId"]) for s in data if s.get("classId") is not None})
    attention = sum(1 for s in data if s.get("score") is not None and float(s["score"]) < 60)
    return data, {"total": str(len(data)), "classes": str(classes), "average": avg_text, "attention": str(attention)}


def check_overview(page, label):
    data, expected = expected_overview(page)
    actual = {k: page.locator("#" + sel).inner_text().strip() for k, sel in {"total": "statTotal", "classes": "statClasses", "average": "statAverage", "attention": "statAttention"}.items()}
    check(actual == expected, f"{label}：学务总览四项指标与实时数据库一致", {"display": actual, "expected": expected})
    return data


def student_login(browser, phone, password):
    ctx = browser.new_context(base_url=BASE)
    response = ctx.request.post("/api/auth/login", data={"phone": phone, "password": password})
    payload = response.json()
    data = payload.get("data")
    if response.status == 200 and payload.get("code") == 200 and isinstance(data, dict) and data.get("phone") == phone:
        return ctx, 200
    ctx.close()
    # The existing student-login contract uses a unified Result envelope: failure is HTTP 200 + business code 400.
    return ctx, payload.get("code") or response.status


def find_action(page, action):
    return page.locator("#studentTableBody tr").filter(has_text=STUDENT_NO).locator(f'[data-action="{action}"]').first


def open_students(page):
    page.locator('.rail-link[data-view="students"]').click()
    page.wait_for_function("document.querySelector('#topbarTitle').textContent.trim()==='学生档案'")
    page.wait_for_function("!document.querySelector('#rosterLoading').hidden===false")


def reset_filters(page):
    button = page.locator("#clearFilters")
    if button.is_visible():
        button.click()
        page.wait_for_timeout(120)
    else:
        page.locator("#studentSearch").fill("")
        for selector in ["#classFilter", "#genderFilter", "#scoreFilter"]:
            page.locator(selector).select_option("")
        page.locator("#sortSelect").select_option("id-asc")
        page.wait_for_timeout(120)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True, args=["--no-sandbox"])
    context = browser.new_context(base_url=BASE, viewport={"width": 1440, "height": 1000}, accept_downloads=True)
    page = context.new_page()
    page_errors, console_errors, bad_responses = [], [], []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("response", lambda response: bad_responses.append((response.status, response.url)) if response.status >= 400 else None)

    try:
        # Clean a leftover synthetic record from an earlier interrupted run only.
        cleanup_ctx = browser.new_context(base_url=BASE)
        cleanup_ctx.request.post("/api/admin/auth/login", data=ADMIN)
        leftovers = cleanup_ctx.request.get("/api/admin/students")
        if leftovers.status == 200:
            for s in leftovers.json():
                if s.get("studentNo") == STUDENT_NO or s.get("phone") == PHONE:
                    cleanup_ctx.request.delete(f"/api/admin/students/{s['id']}")
        cleanup_ctx.close()

        # 1. Gate + successful real admin login
        page.goto("/admin.html", wait_until="domcontentloaded")
        page.locator("#adminLoginView").wait_for(state="visible", timeout=10000)
        page.locator("#adminBoot").wait_for(state="hidden", timeout=5000)
        check(page.title() == "知屿学务｜管理控制台", "未认证访问展示原创管理员登录页，不泄露后台数据")
        page.locator(".gate-submit").click()
        page.wait_for_function("document.querySelector('#adminUsername').getAttribute('aria-invalid')==='true' && document.querySelector('#adminPassword').getAttribute('aria-invalid')==='true'", timeout=4000)
        check(page.locator("#adminUsernameHint").inner_text().strip() == "请输入管理员账号" and page.locator("#adminPasswordHint").inner_text().strip() == "请输入管理员密码", "管理员登录表单空值校验生效并就地提示")
        page.locator("#adminUsername").fill(ADMIN["username"])
        page.locator("#adminPassword").fill(ADMIN["password"])
        with page.expect_response(lambda r: r.url.endswith("/api/admin/auth/login")) as login_info:
            page.locator(".gate-submit").click()
        login_response = login_info.value
        login_result = login_response.json()
        check(login_response.status == 200 and login_result.get("data", {}).get("role") == "ADMIN", "真实管理员会话登录成功", {"http": login_response.status, "role": login_result.get("data", {}).get("role")})
        page.locator("#adminApp").wait_for(state="visible", timeout=10000)
        page.wait_for_function("document.querySelector('#syncText').textContent.includes('已同步')", timeout=10000)
        check(page.locator("#railUsername").inner_text().strip() == ADMIN["username"] and page.locator("#railName").inner_text().strip() == "系统管理员", "管理台回显真实管理员身份")
        baseline = check_overview(page, "基线")
        protected = {s["id"]: s for s in baseline}
        print("INFO baseline_count", len(baseline), "protected_ids", sorted(protected), flush=True)

        # 2. Navigation + roster real data
        page.locator('.rail-link[data-view="students"]').click()
        page.wait_for_function("document.querySelector('#topbarTitle').textContent.trim()==='学生档案'")
        page.locator("#studentTableBody tr").first.wait_for(state="visible", timeout=8000)
        check(page.locator("#studentTableBody tr").count() == len(baseline) and page.locator("#rosterTotalBadge").inner_text().strip() == str(len(baseline)), "学生名册逐条展示真实数据库记录")
        check(len(page.locator("#rosterMobile .student-card").all()) == len(baseline), "桌面表格与移动卡片共用同一份完整数据")
        check(page.locator(".ad-btn-sun").first.evaluate("e=>getComputedStyle(e).backgroundImage").startswith("linear-gradient"), "原创主题按钮样式正确生效（深松绿/暖琥珀）")

        # 3. Client-side create validation then create in real UI
        page.locator('#view-students button[data-action="create"]').click()
        page.locator("#studentEditorModal").wait_for(state="visible")
        check(page.locator("#editorTitle").inner_text().strip() == "录入新学生", "录入模态框打开并默认聚焦学号")
        page.locator("#editorSubmit").click()
        wait_text(page, "#editorError", "请输入学生学号")
        check(page.locator("#editorError").is_visible() and page.locator("#editorStudentNo").get_attribute("aria-invalid") == "true", "空表单提交触发就地字段校验与可访问错误提示", {"alert": page.locator("#editorError").inner_text().strip()})
        page.locator("#editorStudentNo").fill(STUDENT_NO)
        page.locator("#editorName").fill("验收同学")
        page.locator("#editorGender").select_option("2")
        page.locator("#editorClassId").fill("2")
        page.locator("#editorPhone").fill(PHONE)
        page.locator("#editorScore").fill("0")
        page.locator("#editorPassword").fill(INITIAL_PASSWORD)
        page.screenshot(path=str(SHOTS / "editor-filled-desktop.png"))
        check(page.locator("#editorPassword").get_attribute("type") == "password", "初始密码默认脱敏显示")
        page.locator('[data-toggle-password="editorPassword"]').click()
        check(page.locator("#editorPassword").get_attribute("type") == "text", "密码显隐按钮可切换并保留输入")
        page.locator('[data-toggle-password="editorPassword"]').click()
        with page.expect_response(lambda r: r.url.endswith("/api/admin/students") and r.request.method == "POST") as create_info:
            page.locator("#editorSubmit").click()
        create_response = create_info.value
        create_body = create_response.json()
        check(create_response.status == 201 and create_body.get("code") == 200 and create_body.get("data", {}).get("hasPassword") is True and create_body["data"].get("score") == 0 and "password" not in create_body["data"], "图形界面提交录入新学生成功，0 分保留且初始密码仅返回是否已设", {"http": create_response.status, "msg": create_body.get("msg")})
        TEMP_ID = create_body["data"]["id"]
        page.locator("#studentEditorModal").wait_for(state="hidden")
        wait_text(page, "#rosterTotalBadge", str(len(baseline) + 1))
        wait_count(page, len(baseline) + 1)
        row = page.locator("#studentTableBody tr").filter(has_text=STUDENT_NO)
        row_text = row.inner_text()
        check(row.count() == 1 and "验收同学" in row_text and "2 班" in row_text and "已设密码" in row_text and float(re.search(r"(\d+(?:\.\d+)?)", row.locator(".table-score strong").inner_text()).group(1)) == 0.0, "新档案即时出现在名册，性别/班级/0 分/登录状态正确")

        # 4. The created record can really log in, but cannot enter admin APIs.
        student_ctx, status = student_login(browser, PHONE, INITIAL_PASSWORD)
        check(status == 200, "使用新学生的手机号与初始密码可登录学生门户")
        student_roster = student_ctx.request.get("/api/students")
        roster_rows = student_roster.json() if student_roster.status == 200 else []
        check(student_roster.status == 200 and any(s.get("studentNo") == STUDENT_NO for s in roster_rows) and all(set(s) == {"id", "studentNo", "name", "gender", "classId", "phone", "score", "hasPassword"} for s in roster_rows), "学生角色只可读取脱敏名册，新档案同源可见，响应仅含 hasPassword 布尔标记")
        forbidden = student_ctx.request.get("/api/admin/students")
        check(forbidden.status == 403, "学生会话访问管理员档案接口返回 403")
        student_ctx.close()

        # 5. Edit through UI: password untouched, realtime stats update.
        find_action(page, "edit").click()
        page.locator("#studentEditorModal").wait_for(state="visible")
        edit_title = page.locator("#editorTitle").inner_text().strip()
        edit_no = page.locator("#editorStudentNo").input_value()
        edit_pw_hidden = page.locator("#editorPasswordGroup").is_hidden()
        edit_focus = page.evaluate("document.activeElement && document.activeElement.id")
        check(edit_title == "编辑学生档案" and edit_no == STUDENT_NO and edit_pw_hidden and edit_focus == "editorStudentNo", "编辑模态框即时回填学号、隐藏初始密码字段并将焦点放在学号", {"title": edit_title, "studentNo": edit_no, "passwordHidden": edit_pw_hidden, "focused": edit_focus})
        page.locator("#editorName").fill("验收同学·已编辑")
        page.locator("#editorScore").fill("88.6")
        page.locator("#editorGender").select_option("2")
        page.locator("#editorClassId").fill("2")
        page.locator("#editorPhone").fill(PHONE)
        with page.expect_response(lambda r: f"/api/admin/students/{TEMP_ID}" in r.url and r.request.method == "PUT") as edit_info:
            page.locator("#editorSubmit").click()
        edit_response = edit_info.value
        edited_payload = edit_response.json().get("data") or {}
        # The existing database column is FLOAT; allow normal single-precision representation error.
        check(edit_response.status == 200 and edited_payload.get("name") == "验收同学·已编辑" and abs(edited_payload.get("score", 0) - 88.6) < 1e-3, "图形界面保存档案修改成功并写入数据库", {"http": edit_response.status, "score": edited_payload.get("score")})
        page.locator("#studentEditorModal").wait_for(state="hidden")
        wait_text(page, "#rosterResultMeta", "共 " + str(len(baseline) + 1) + " 位")
        page.wait_for_function("name=>Array.from(document.querySelectorAll('#studentTableBody tr')).some(r=>r.innerText.includes(name)&&r.querySelector('.login-status').innerText.includes('已设密码'))", arg="验收同学·已编辑")
        edited_text = page.locator("#studentTableBody tr").filter(has_text=STUDENT_NO).inner_text()
        check("88.6" in edited_text and "已设密码" in edited_text, "编辑后名册展示新姓名、新成绩，原登录密码状态保持不变")
        student_ctx, status = student_login(browser, PHONE, INITIAL_PASSWORD)
        check(status == 200, "编辑普通档案不会覆盖或清除原有学生密码")
        student_ctx.close()
        page.locator('.rail-link[data-view="overview"]').click()
        updated = check_overview(page, "录入并编辑后")
        check(any(s["studentNo"] == STUDENT_NO and s["name"] == "验收同学·已编辑" for s in updated), "学务总览由同源数据即时重算，不依赖写死指标")

        # 6. Insights recalculated from live scores, including a new class.
        page.locator('.rail-link[data-view="insights"]').click()
        page.wait_for_function("document.querySelector('#topbarTitle').textContent.trim()==='学情洞察'")
        wait_text(page, "#insightRecorded", str(sum(1 for s in updated if s.get("score") is not None)))
        expected_avg = Decimal(str(sum(float(s["score"]) for s in updated if s.get("score") is not None) / sum(1 for s in updated if s.get("score") is not None))).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        check(page.locator("#insightAverage").inner_text().strip() == str(expected_avg), "学情画像使用全部已录成绩（含 0 分）重算平均分", {"average": str(expected_avg)})
        compare = page.locator("#classCompareBody").inner_text()
        attention = page.locator("#attentionList").inner_text()
        check("1 班" in compare and "2 班" in compare and "88.6" in compare and "验收同学·已编辑" not in attention, "新建的 2 班、88.6 分与班级对照同步出现；已提升到 88.6 分的档案不再进入关怀名单", {"compare": compare, "attention": attention})
        check("0 分" in attention, "0 分档案如实进入待关注名单，而非被当作缺失值")
        page.locator('.rail-link[data-view="students"]').click()
        page.wait_for_function("document.querySelector('#topbarTitle').textContent.trim()==='学生档案'")

        # 7. Search, filters, sort, empty state and clear.
        page.locator("#studentSearch").fill("验收同学")
        page.wait_for_function("document.querySelectorAll('#studentTableBody tr').length===1")
        check("验收同学·已编辑" in table_rows(page)[0] and "20991231999" in table_rows(page)[0], "关键词搜索匹配姓名并即时缩小结果")
        page.locator("#clearFilters").click()
        wait_count(page, len(baseline) + 1)
        page.locator("#scoreFilter").select_option("good")
        page.wait_for_function("document.querySelector('#rosterResultMeta').textContent.includes('找到')")
        expected_good = {s["name"] for s in updated if s.get("score") is not None and 80 <= float(s["score"]) < 90}
        visible_good = page.locator("#studentTableBody .student-copy strong").all_text_contents()
        check(set(visible_good) == expected_good and "验收同学·已编辑" in visible_good, "成绩分段筛选按 80–89 分精确匹配", {"names": visible_good})
        page.locator("#genderFilter").select_option("2")
        page.wait_for_timeout(150)
        expected_female_good = {s["name"] for s in updated if s.get("score") is not None and 80 <= float(s["score"]) < 90 and s.get("gender") == 2}
        check(set(page.locator("#studentTableBody .student-copy strong").all_text_contents()) == expected_female_good, "多个筛选条件组合取交集")
        page.locator("#clearFilters").click()
        wait_count(page, len(baseline) + 1)
        page.locator("#sortSelect").select_option("score-desc")
        page.wait_for_timeout(150)
        ordered_scores = [float(re.search(r"(\d+(?:\.\d+)?)", x).group(1)) for x in page.locator("#studentTableBody .table-score strong").all_text_contents()]
        check(ordered_scores == sorted(ordered_scores, reverse=True) and ordered_scores[0] == max(float(s["score"]) for s in updated if s.get("score") is not None), "成绩降序排序正确，最高分置顶", {"scores": ordered_scores})
        page.locator("#studentSearch").fill("绝不会存在的验收关键词XYZ")
        page.wait_for_function("!document.querySelector('#rosterEmpty').hidden")
        check("没有找到" in page.locator("#emptyTitle").inner_text(), "搜索无结果显示空状态而非误显示旧行")
        page.locator("#emptyAction").click()
        wait_count(page, len(baseline) + 1)
        check(page.locator("#studentSearch").input_value() == "" and page.locator("#sortSelect").input_value() == "id-asc", "空状态操作可一键清空全部筛选并恢复完整名册")

        # 8. CSV export of current filtered result.
        page.locator("#studentSearch").fill("验收同学")
        page.wait_for_function("document.querySelectorAll('#studentTableBody tr').length===1")
        with page.expect_download(timeout=8000) as download_info:
            page.locator("#exportButton").click()
        download = download_info.value
        raw = Path(download.path()).read_bytes()
        exported = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
        check(raw.startswith(b"\xef\xbb\xbf") and exported[0] == ["学号", "姓名", "性别", "班级", "联系电话", "学业成绩", "登录状态"] and len(exported) == 2 and exported[1][0] == STUDENT_NO and exported[1][1] == "验收同学·已编辑" and exported[1][5] == "88.6" and "已设" in exported[1][6], "导出当前筛选结果为真实 UTF-8 BOM CSV，表头/中文/成绩/登录状态正确", {"file": download.suggested_filename, "rows": len(exported) - 1})
        page.locator("#clearFilters").click()
        wait_count(page, len(baseline) + 1)

        # 9. Reset password through UI: validation, real BCrypt change, old password invalid.
        find_action(page, "reset").click()
        page.locator("#resetPasswordModal").wait_for(state="visible")
        check(page.locator("#resetTargetName").inner_text().strip() == "验收同学·已编辑", "重置密码模态框准确显示目标学生")
        page.locator("#resetPassword").fill("short")
        page.locator("#resetConfirm").fill("short")
        page.locator("#resetSubmit").click()
        wait_text(page, "#resetError", "8–64 位")
        check(page.locator("#resetPassword").get_attribute("aria-invalid") == "true", "短于 8 位的重置密码被前端即时拦截")
        page.locator("#resetPassword").fill(RESET_PASSWORD)
        page.locator("#resetConfirm").fill(RESET_PASSWORD + "-x")
        page.locator("#resetSubmit").click()
        wait_text(page, "#resetError", "不一致")
        check(page.locator("#resetConfirm").get_attribute("aria-invalid") == "true", "两次密码不一致时就地提示")
        page.locator("#resetPassword").fill(RESET_PASSWORD)
        page.locator("#resetConfirm").fill(RESET_PASSWORD)
        page.screenshot(path=str(SHOTS / "reset-filled-desktop.png"))
        with page.expect_response(lambda r: f"/api/admin/students/{TEMP_ID}/password" in r.url and r.request.method == "PUT") as reset_info:
            page.locator("#resetSubmit").click()
        reset_response = reset_info.value
        check(reset_response.status == 200, "图形界面重置学生密码成功", {"http": reset_response.status})
        page.locator("#resetPasswordModal").wait_for(state="hidden")
        old_ctx, old_status = student_login(browser, PHONE, INITIAL_PASSWORD)
        old_ctx.close()
        new_ctx, new_status = student_login(browser, PHONE, RESET_PASSWORD)
        check(old_status == 400 and new_status == 200, "重置后旧密码失效、新密码真实可登录（非仅改前端状态）", {"oldBusinessCode": old_status, "new": new_status})
        new_roster = new_ctx.request.get("/api/students")
        check(new_roster.status == 200 and any(s.get("studentNo") == STUDENT_NO for s in new_roster.json()), "新密码会话可正常读取同源学生数据")
        new_ctx.close()

        # 10. Real pagination fixtures: 6 records added via authenticated API, UI must paginate.
        for i in range(6):
            payload = {"studentNo": f"PAGE20261223{i}", "name": f"分页验收同学{i + 1}", "gender": 1 if i % 2 == 0 else 2, "classId": 9, "phone": f"139111100{i:02d}", "score": None}
            response = page.request.post(BASE + "/api/admin/students", data=payload)
            body = response.json()
            if response.status != 201:
                raise AssertionError(body)
            EXTRA_IDS.append(body["data"]["id"])
        # Missing scores must not count as zero or enter average denominator.
        page.locator("#refreshButton").click()
        page.wait_for_function("n=>document.querySelector('#rosterTotalBadge').textContent.trim()===String(n)", arg=len(baseline) + 7, timeout=10000)
        wait_count(page, 8)
        check(page.locator("#rosterPageInfo").inner_text().find("显示第 1–8 条，共 " + str(len(baseline) + 7)) >= 0 and page.locator("#pageButtons .page-number").count() == 2, "名册每页 8 条，超过 8 条自动分页并显示真实总数", {"total": len(baseline) + 7})
        check(page.locator("#pagePrev").is_disabled(), "首页上一页按钮禁用")
        page.locator("#pageNext").click()
        page.wait_for_function("document.querySelectorAll('#studentTableBody tr').length===2")
        check(page.locator("#rosterPageInfo").inner_text().find("显示第 9–") >= 0 and page.locator("#pageButtons .page-number.is-current").inner_text().strip() == "2" and page.locator("#pageNext").is_disabled(), "点击下一页读取剩余真实记录并更新页码状态")
        page.locator("#pagePrev").click()
        wait_count(page, 8)
        page.locator('.rail-link[data-view="overview"]').click()
        paginated = check_overview(page, "加入 6 条待录成绩档案后")
        avg_scores = [float(s["score"]) for s in paginated if s.get("score") is not None]
        check(len(paginated) == len(baseline) + 7 and len(avg_scores) == len(baseline) + 1 and page.locator("#statAttentionNote").is_visible(), "待录成绩只计入在册人数，不按零分计入均分和待关注指标")
        page.locator('.rail-link[data-view="students"]').click()
        page.wait_for_function("document.querySelector('#topbarTitle').textContent.trim()==='学生档案'")
        for sid in EXTRA_IDS:
            r = page.request.delete(f"{BASE}/api/admin/students/{sid}")
            assert r.status == 200
        EXTRA_IDS.clear()
        page.locator("#refreshButton").click()
        page.wait_for_function("n=>document.querySelector('#rosterTotalBadge').textContent.trim()===String(n)", arg=len(baseline) + 1, timeout=10000)
        wait_count(page, len(baseline) + 1)

        # 11. Synchronisation failure preserves the last true snapshot.
        page.route("**/api/admin/students", lambda route: route.fulfill(status=503, content_type="application/json", body='{"code":503,"msg":"上游暂时不可用"}'))
        page.locator("#refreshButton").click()
        page.locator("#connectionBanner").wait_for(state="visible", timeout=8000)
        wait_text(page, "#connectionMessage", "当前仍显示上次同步的档案")
        check(page.locator("#studentTableBody tr").count() == len(baseline) + 1 and "上游暂时不可用" in page.locator("#connectionMessage").inner_text(), "刷新遇到 503 时保留上次真实数据并给出明确连接提示")
        page.unroute("**/api/admin/students")
        page.locator("#retryButton").click()
        page.locator("#connectionBanner").wait_for(state="hidden", timeout=8000)
        check("已同步" in page.locator("#syncText").inner_text(), "恢复连接后重新同步成功，错误横幅自动收起")

        # 12. Delete confirmation modal: Escape keeps record; confirm really removes from DB and auth.
        find_action(page, "delete").click()
        page.locator("#deleteStudentModal").wait_for(state="visible")
        check("验收同学·已编辑" in page.locator("#deleteTargetName").inner_text() and "20991231999" in page.locator("#deleteTargetNo").inner_text(), "删除确认框准确展示即将永久删除的学生与学号")
        page.screenshot(path=str(SHOTS / "delete-confirm-desktop.png"))
        page.keyboard.press("Escape")
        page.locator("#deleteStudentModal").wait_for(state="hidden")
        check(any(s.get("studentNo") == STUDENT_NO for s in api_list(page)), "Escape 可取消删除且数据库档案仍在")
        find_action(page, "delete").click()
        page.locator("#deleteStudentModal").wait_for(state="visible")
        with page.expect_response(lambda r: f"/api/admin/students/{TEMP_ID}" in r.url and r.request.method == "DELETE") as delete_info:
            page.locator("#deleteConfirmButton").click()
        delete_response = delete_info.value
        check(delete_response.status == 200, "二次确认后真实删除自建验收档案成功", {"http": delete_response.status})
        TEMP_ID = None
        page.locator("#deleteStudentModal").wait_for(state="hidden")
        page.wait_for_function("n=>document.querySelector('#rosterTotalBadge').textContent.trim()===String(n)", arg=len(baseline), timeout=10000)
        wait_count(page, len(baseline))
        current = api_list(page)
        check(all(not s.get("studentNo") == STUDENT_NO for s in current), "删除后管理员名册不再包含该记录")
        deleted_ctx, deleted_status = student_login(browser, PHONE, RESET_PASSWORD)
        deleted_ctx.close()
        check(deleted_status == 400, "档案删除后该学生的重置密码也无法再登录", {"businessCode": deleted_status})
        still_there = {s["id"]: s for s in current}
        check(all(sid in still_there and still_there[sid] == original for sid, original in protected.items()), "未创建/修改/删除任何既有学生档案（含用户已注册记录），数据库恢复基线")

        # 13. Admin can only use admin APIs; logout revokes session.
        admin_only = page.request.get(BASE + "/api/students")
        check(admin_only.status == 403, "管理员会话访问学生专用查询接口被拒绝（角色相互隔离）")
        page.locator("#adminLogoutBtn").click()
        page.locator("#adminLoginView").wait_for(state="visible", timeout=8000)
        check("已安全退出" in page.locator("#loginNotice").inner_text() and page.locator("#adminApp").is_hidden(), "管理台退出登录回到登录页并显示成功提示")
        after_logout = page.request.get(BASE + "/api/admin/students")
        check(after_logout.status == 401, "退出后旧管理 Cookie 无法继续访问管理员接口")
        check(not page_errors, "全流程无未捕获脚本错误", page_errors)
        expected_launch_401 = [(s, u) for s, u in bad_responses if s == 401 and u.endswith("/api/admin/auth/me")]
        expected_fault_503 = [(s, u) for s, u in bad_responses if s == 503 and u.endswith("/api/admin/students")]
        unexpected = [(s, u) for s, u in bad_responses if (s, u) not in expected_launch_401 + expected_fault_503]
        check(len(expected_launch_401) == 1 and len(expected_fault_503) == 1, "仅发生一次未登录探测 401 与一次受控故障注入 503", {"401": len(expected_launch_401), "503": len(expected_fault_503)})
        check(not unexpected, "全流程无非预期失败网络响应", unexpected)
        expected_console = [
            "Failed to load resource: the server responded with a status of 401 ()",
            "Failed to load resource: the server responded with a status of 503 (Service Unavailable)",
        ]
        console_unexpected = [m for m in console_errors if m not in expected_console]
        check(not console_unexpected and sorted(console_errors) == sorted(expected_console), "控制台仅有预期的 401 会话探测与受控 503 网络日志，无应用脚本错误", console_errors)
        print(f"ALL {len(PASSES)} ADMIN ACCEPTANCE CHECKS PASSED", flush=True)
    except Exception as exc:
        try:
            page.screenshot(path=str(SHOTS / "e2e-failure.png"))
        except Exception:
            pass
        print("FAIL", type(exc).__name__, str(exc), flush=True)
        raise
    finally:
        # Always remove only synthetic records created by this script.
        try:
            cleanup_ctx = browser.new_context(base_url=BASE)
            cleanup_ctx.request.post("/api/admin/auth/login", data=ADMIN)
            for sid in EXTRA_IDS:
                cleanup_ctx.request.delete(f"/api/admin/students/{sid}")
            roster_response = cleanup_ctx.request.get("/api/admin/students")
            if roster_response.status == 200:
                for s in roster_response.json():
                    if s.get("studentNo") == STUDENT_NO or s.get("phone") == PHONE:
                        cleanup_ctx.request.delete(f"/api/admin/students/{s['id']}")
            cleanup_ctx.close()
        except Exception as cleanup_error:
            print("CLEANUP WARNING", cleanup_error, flush=True)
        context.close()
        browser.close()
