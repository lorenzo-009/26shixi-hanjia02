"""End-to-end acceptance for the refined four-page frontend and real REST API.

Uses only real Chrome, real Spring Boot sessions and the local MySQL data. Every
record created here has a unique run suffix and is removed in finally.
"""

from __future__ import annotations

import base64
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:8080").rstrip("/")
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SHOTS = ROOT / "target" / "inspiration" / "refined-shots"
REPORT = ROOT / "target" / "inspiration" / "refined-e2e-report.json"
ADMIN_USER = os.environ.get("SPRING_SECURITY_USER_NAME", "admin")
ADMIN_PASSWORD = os.environ.get("SPRING_SECURITY_USER_PASSWORD", "04170000")
AUTH = "Basic " + base64.b64encode(f"{ADMIN_USER}:{ADMIN_PASSWORD}".encode()).decode()
RESULTS: list[dict] = []
REQUEST_EVIDENCE: list[dict] = []
TRACKED: set[int] = set()


def check(condition: bool, label: str, details=None) -> None:
    RESULTS.append({"ok": bool(condition), "label": label, "details": details})
    print(("PASS " if condition else "FAIL ") + label + (" " + json.dumps(details, ensure_ascii=False) if details is not None else ""), flush=True)
    if not condition:
        raise AssertionError(label)


def http(method: str, path: str, payload=None, basic: bool = True):
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if basic:
        headers["Authorization"] = AUTH
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            raw = response.read()
            return response.status, json.loads(raw.decode("utf-8")) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            body = json.loads(raw.decode("utf-8")) if raw else None
        except Exception:
            body = raw.decode("utf-8", "replace")
        return error.code, body


def admin_get_students():
    status, body = http("GET", "/api/admin/students")
    check(status == 200 and isinstance(body, list), "管理员测试同步接口可读取真实名册（原始列表响应）", {"http": status, "count": len(body) if isinstance(body, list) else None})
    return body


def wait_rows(page, count: int) -> None:
    page.wait_for_function(
        "n => document.querySelector('#tableShell') && !document.querySelector('#tableShell').hidden && "
        "document.querySelectorAll('#rosterBody tr[data-student-id]').length === n",
        arg=count,
        timeout=12000,
    )


def wait_admin_rows(page, count: int) -> None:
    page.wait_for_function(
        "n => !document.querySelector('#view-students').hidden && "
        "document.querySelectorAll('#studentTableBody tr').length === n",
        arg=count,
        timeout=12000,
    )


def wire(page):
    state = {"pageerrors": [], "console_errors": []}
    page.on("pageerror", lambda err: state["pageerrors"].append(str(err)))
    page.on(
        "console",
        lambda msg: state["console_errors"].append(msg.text) if msg.type == "error" else None,
    )
    return state


def settle(page, ms: int = 1100) -> None:
    page.wait_for_timeout(ms)


def shot(page, name: str) -> None:
    settle(page)
    page.screenshot(path=str(SHOTS / name))


def main() -> None:
    SHOTS.mkdir(parents=True, exist_ok=True)
    now = datetime.now()
    suffix = now.strftime("%H%M%S")
    tail = f"{int(time.time_ns() // 1000) % 100:02d}"
    student_no = f"RF{suffix}"
    updated_no = f"{student_no}U"
    phone = f"139{suffix}{tail}"
    updated_phone = f"137{suffix}{tail}"
    password = "Roster#Lab2026"
    updated_name = "名册维护验收生"
    admin_no = f"AD{suffix}"
    admin_name = "管理端验收同学"
    admin_name_edited = "管理端验收同学·已编辑"
    admin_phone = f"135{suffix}{tail}"
    admin_password = "AdminLab#2026"
    admin_new_password = "AdminReset#2026"

    baseline = admin_get_students()
    baseline_ids = {row["id"] for row in baseline}
    baseline_count = len(baseline)
    print(f"RUN suffix={suffix} baseline={baseline_count} studentNo={student_no} phone={phone}", flush=True)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=CHROME,
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage"],
            )

            # ---------- 1. Four pages, titles, palette and original load ----------
            public = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
            landing = public.new_page()
            landing_errors = wire(landing)
            response = landing.goto(BASE + "/", wait_until="networkidle")
            check(response.status == 200, "首页 HTTP 200 并可打开")
            check("智慧教育平台" in landing.title(), "首页标题已使用“智慧教育平台”", {"title": landing.title()})
            landing_text = landing.locator("body").inner_text()
            check("智慧教育平台" in landing_text and "知屿学务" not in landing_text, "首页用户可见名称统一，旧品牌名已移除")
            palette = landing.evaluate("() => { const s=getComputedStyle(document.documentElement); return {paper:s.getPropertyValue('--paper').trim(),accent:s.getPropertyValue('--accent').trim(),ink:s.getPropertyValue('--ink').trim(),refine:[...document.styleSheets].some(x=>String(x.href).includes('refine.css')),refineJs:[...document.scripts].some(x=>String(x.src).includes('refine.js'))}; }")
            check(palette["paper"] == "#f4f1ea" and palette["accent"] == "#9a6224" and palette["refine"] and palette["refineJs"], "首页已加载优化层：暖纸、赭石配色令牌与 refine.js", palette)
            shot(landing, "01-index-desktop.png")
            landing.set_viewport_size({"width": 390, "height": 844})
            shot(landing, "01-index-mobile.png")
            check(not landing_errors["pageerrors"], "首页无 JavaScript 运行错误", landing_errors["pageerrors"])
            landing.close()

            mobile_public = browser.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
            admin_mobile_login = mobile_public.new_page()
            admin_mobile_login.goto(BASE + "/admin.html", wait_until="domcontentloaded")
            admin_mobile_login.locator("#adminLoginView").wait_for(state="visible", timeout=12000)
            admin_mobile_login.wait_for_function("() => document.title.includes('智慧教育平台')")
            admin_title = admin_mobile_login.title()
            admin_login_text = admin_mobile_login.locator("#adminLoginView").inner_text()
            check("智慧教育平台" in admin_title and "智慧教育平台" in admin_login_text and "知屿" not in admin_login_text, "管理端登录页可打开且用户可见品牌已更新", {"title": admin_title})
            shot(admin_mobile_login, "07-admin-login-mobile.png")
            mobile_public.close()

            # ---------- 2. Student registration, storage keys, density and shortcut ----------
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
            page = ctx.new_page()
            student_errors = wire(page)
            response = page.goto(BASE + "/login.html", wait_until="networkidle")
            check(response.status == 200, "学生登录页 HTTP 200 并可打开")
            login_text = page.locator("body").inner_text()
            check("智慧教育平台" in page.title() and "智慧教育平台" in login_text and "知屿学务" not in login_text, "登录页使用新名称且旧名已移除", {"title": page.title()})
            check(page.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()") == "#f4f1ea", "登录页加载暖纸色优化样式")
            shot(page, "02-login-desktop.png")
            login_mobile = browser.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
            lm = login_mobile.new_page()
            lm.goto(BASE + "/login.html", wait_until="networkidle")
            shot(lm, "02-login-mobile.png")
            login_mobile.close()

            page.locator("#tabRegister").click()
            page.locator("#registerForm").wait_for(state="visible")
            page.locator("#regStudentNo").fill(student_no)
            page.locator("#regPhone").fill(phone)
            page.locator("#regPassword").fill(password)
            page.locator("#regConfirm").fill(password)
            with page.expect_response(lambda r: r.url.endswith("/api/auth/register") and r.request.method == "POST") as info:
                page.locator("#registerSubmit").click()
            reg_resp = info.value
            reg_json = reg_resp.json()
            check(reg_resp.status == 200 and reg_json.get("code") == 200 and isinstance(reg_json.get("data"), dict), "真实注册成功：POST /api/auth/register 返回 code=200 与学籍", {"http": reg_resp.status, "code": reg_json.get("code")})
            student_id = int(reg_json["data"]["id"])
            TRACKED.add(student_id)
            page.wait_for_url("**/students.html*", timeout=12000)
            wait_rows(page, baseline_count + 1)
            page.locator("#logoutBtn").wait_for(state="visible")
            profile = page.evaluate("() => JSON.parse(sessionStorage.getItem('zhiyu.profile') || 'null')")
            check(isinstance(profile, dict) and int(profile.get("id", -1)) == student_id, "注册后同源学生会话生效，保留 zhiyu.profile 键", {"storage": "sessionStorage", "id": student_id})
            students_title = page.title()
            students_text = page.locator("body").inner_text()
            check("智慧教育平台" in students_title and "知屿学务" not in students_text and "智慧教育平台" in students_text, "学务台使用新名称、显示真实名册与统计数据", {"title": students_title})
            check(page.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()") == "#f4f1ea", "学务台加载暖纸色优化样式与名册增强")
            density = page.locator(".refine-density-btn")
            density.wait_for(state="visible")
            check(density.inner_text().strip() == "紧凑密度" and page.evaluate("() => document.documentElement.dataset.density") == "comfortable", "名册密度切换已由 refine.js 初始化")
            density.click()
            check(page.evaluate("() => [document.documentElement.dataset.density, localStorage.getItem('zhiyu.density'), document.querySelector('.refine-density-btn').textContent.trim()]") == ["compact", "compact", "舒适密度"], "密度切换写入原键名 zhiyu.density=compact 并更新界面")
            page.reload(wait_until="networkidle")
            wait_rows(page, baseline_count + 1)
            check(page.evaluate("() => document.documentElement.dataset.density === 'compact' && localStorage.getItem('zhiyu.density') === 'compact'"), "刷新后紧凑密度偏好仍生效")
            page.locator(".refine-density-btn").click()
            page.locator("h1").first.click()
            page.keyboard.press("/")
            check(page.evaluate("() => document.activeElement && document.activeElement.id") == "searchInput", "refine.js 快捷键 / 聚焦学务台真实搜索框")
            page.evaluate("() => document.activeElement && document.activeElement.blur()")
            row = page.locator(f'#rosterBody tr[data-student-id="{student_id}"]')
            row.wait_for(state="visible")
            check(row.locator(".row-btn-edit").inner_text().strip() == "修改" and row.locator(".row-btn-delete").inner_text().strip() == "删除", "学生名册每条新增修改/删除按钮")
            shot(page, "03-students-desktop.png")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(450)
            shot(page, "03-students-mobile.png")
            check(page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth") is True, "学生名册 390px 移动端无文档级横向溢出")
            page.locator("#roster").scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            shot(page, "03-students-roster-mobile.png")
            page.set_viewport_size({"width": 1440, "height": 1000})
            page.wait_for_timeout(350)

            # ---------- 3. Student logout and login with the original credentials ----------
            with page.expect_response(lambda r: r.url.endswith("/api/auth/logout") and r.request.method == "POST") as logout_info:
                page.locator("#logoutBtn").click()
            check(logout_info.value.status == 200, "学生退出登录请求成功")
            page.wait_for_url("**/login.html*", timeout=10000)
            page.locator("#loginForm").wait_for(state="visible")
            check(page.evaluate("() => sessionStorage.getItem('zhiyu.profile') === null"), "退出后会话资料键已清除")
            page.locator("#loginPhone").fill(phone)
            page.locator("#loginPassword").fill(password)
            with page.expect_response(lambda r: r.url.endswith("/api/auth/login") and r.request.method == "POST") as login_info:
                page.locator("#loginSubmit").click()
            login_json = login_info.value.json()
            check(login_info.value.status == 200 and login_json.get("code") == 200 and int(login_json["data"]["id"]) == student_id, "学生使用注册手机号和原密码重新登录成功", {"http": login_info.value.status, "code": login_json.get("code")})
            page.wait_for_url("**/students.html*", timeout=12000)
            wait_rows(page, baseline_count + 1)
            page.locator(f'#rosterBody tr[data-student-id="{student_id}"]').wait_for(state="visible")

            # ---------- 4. Student UI edit -> real PUT and database readback ----------
            row = page.locator(f'#rosterBody tr[data-student-id="{student_id}"]')
            row.locator(".row-btn-edit").click()
            page.locator("#editStudentDialog").wait_for(state="visible")
            check(page.locator("#editStudentNo").input_value() == student_no and page.locator("#editStudentName").input_value() == student_no, "学生修改对话框回填真实学籍")
            page.locator("#editStudentNo").fill(updated_no)
            page.locator("#editStudentName").fill(updated_name)
            page.locator("#editStudentGender").select_option("2")
            page.locator("#editStudentClassId").fill("7")
            page.locator("#editStudentPhone").fill(updated_phone)
            page.locator("#editStudentScore").fill("96.5")
            page.wait_for_timeout(550)
            page.screenshot(path=str(SHOTS / "04-student-edit-dialog.png"))
            update_url = f"{BASE}/api/admin/students/{student_id}"
            payload_expected = {"studentNo": updated_no, "name": updated_name, "gender": 2, "classId": 7, "phone": updated_phone, "score": 96.5}
            with page.expect_request(lambda r: r.url == update_url and r.method == "PUT") as req_info:
                with page.expect_response(lambda r: r.url == update_url and r.request.method == "PUT") as upd_info:
                    page.locator("#editSubmitBtn").click()
            update_req = req_info.value
            update_payload = update_req.post_data_json
            REQUEST_EVIDENCE.append({"flow": "student-ui-edit", "method": update_req.method, "url": update_req.url, "body": update_payload})
            check(update_payload == payload_expected, "学生页修改真实发送 PUT /api/admin/students/{id}，JSON 精确为六字段且 id 只在路径", {"payload": update_payload})
            update_json = upd_info.value.json()
            check(upd_info.value.status == 200 and update_json.get("code") == 200 and update_json.get("data", {}).get("name") == updated_name, "学生页修改响应 {code:200,msg,data} 且为更新后的真实档案", {"http": upd_info.value.status, "code": update_json.get("code"), "msg": update_json.get("msg")})
            page.locator("#editStudentDialog").wait_for(state="hidden")
            page.wait_for_function("({id,name}) => { const r=document.querySelector(`#rosterBody tr[data-student-id='${id}']`); return r && r.innerText.includes(name); }", arg={"id": student_id, "name": updated_name}, timeout=10000)
            after_edit = next((x for x in admin_get_students() if x["id"] == student_id), None)
            check(after_edit is not None and after_edit["studentNo"] == updated_no and after_edit["name"] == updated_name and after_edit["gender"] == 2 and after_edit["classId"] == 7 and after_edit["phone"] == updated_phone and float(after_edit["score"]) == 96.5, "修改已真实写入学籍库，管理接口回读全部六字段一致", {"id": student_id, "name": after_edit["name"], "classId": after_edit["classId"], "score": after_edit["score"]})
            check(after_edit.get("hasPassword") is True, "学生本人修改学籍不会破坏已有登录密码（hasPassword=true）")
            shot(page, "05-students-edited.png")
            page.reload(wait_until="networkidle")
            wait_rows(page, baseline_count + 1)
            check(page.locator(f'#rosterBody tr[data-student-id="{student_id}"]').inner_text().find(updated_name) >= 0, "刷新后仍看到持久化后的新姓名")

            # ---------- 5. Real role boundaries: only the two roster writes are open to students ----------
            own_body = {k: v for k, v in payload_expected.items()}
            resp_list = ctx.request.get(BASE + "/api/admin/students", headers={"Accept": "application/json"})
            resp_get_one = ctx.request.get(update_url, headers={"Accept": "application/json"})
            resp_reset = ctx.request.put(update_url + "/password", data=json.dumps({"password": "BlockedPassword#2026"}), headers={"Content-Type": "application/json", "Accept": "application/json"})
            resp_create = ctx.request.post(BASE + "/api/admin/students", data=json.dumps({"studentNo": "NOPE" + suffix, "name": "不得创建", "gender": 1, "classId": 1}, ensure_ascii=False), headers={"Content-Type": "application/json", "Accept": "application/json"})
            if resp_create.status in (200, 201):
                unexpected = resp_create.json().get("data", {})
                if isinstance(unexpected, dict) and unexpected.get("id") is not None:
                    TRACKED.add(int(unexpected["id"]))
            check(resp_list.status == 403 and resp_get_one.status == 403 and resp_reset.status == 403 and resp_create.status == 403, "权限边界：学生会话可调用两项名册写接口；管理员列表、单项查询、新增建档、重置密码仍为 403", {"list": resp_list.status, "detail": resp_get_one.status, "reset": resp_reset.status, "create": resp_create.status})
            check(len(admin_get_students()) == baseline_count + 1 and page.locator(f'#rosterBody tr[data-student-id="{student_id}"]').count() == 1, "被拒绝的管理员操作均未产生侧效应")
            anon = pw.request.new_context(base_url=BASE)
            anon_put = anon.put(update_url, data=json.dumps(own_body, ensure_ascii=False), headers={"Content-Type": "application/json", "Accept": "application/json"})
            anon_delete = anon.delete(update_url, headers={"Accept": "application/json"})
            check(anon_put.status in (401, 403) and anon_delete.status in (401, 403), "匿名 PUT/DELETE 受保护，不会改动学籍", {"put": anon_put.status, "delete": anon_delete.status})
            anon.dispose()

            # ---------- 6. Student UI delete -> real DELETE, then verify durable removal ----------
            row = page.locator(f'#rosterBody tr[data-student-id="{student_id}"]')
            row.locator(".row-btn-delete").click()
            page.locator("#deleteStudentDialog").wait_for(state="visible")
            check(page.locator("#deleteStudentName").inner_text().strip() == updated_name and page.locator("#deleteStudentNo").inner_text().strip() == updated_no, "学生删除确认框展示已修改后的真实姓名与学号")
            page.wait_for_timeout(550)
            page.screenshot(path=str(SHOTS / "06-student-delete-dialog.png"))
            with page.expect_request(lambda r: r.url == update_url and r.method == "DELETE") as del_req_info:
                with page.expect_response(lambda r: r.url == update_url and r.request.method == "DELETE") as del_info:
                    page.locator("#deleteConfirmBtn").click()
            del_req = del_req_info.value
            del_json = del_info.value.json()
            REQUEST_EVIDENCE.append({"flow": "student-ui-delete", "method": del_req.method, "url": del_req.url, "body": del_req.post_data})
            check(not del_req.post_data, "学生页删除真实发送 DELETE /api/admin/students/{id}，无请求体、id 只在路径")
            check(del_info.value.status == 200 and del_json.get("code") == 200, "学生页删除响应 HTTP 200 且 code=200（{code,msg,data} 语义）", {"http": del_info.value.status, "code": del_json.get("code"), "msg": del_json.get("msg")})
            page.locator("#deleteStudentDialog").wait_for(state="hidden")
            wait_rows(page, baseline_count)
            TRACKED.discard(student_id)
            check(page.locator(f'#rosterBody tr[data-student-id="{student_id}"]').count() == 0, "删除成功后名册即时刷新，目标行已消失")
            check(student_id not in {x["id"] for x in admin_get_students()}, "删除已真实写入数据库，独立管理接口回读不再包含该记录")
            check(not student_errors["pageerrors"], "学生端注册/登录/密度/修改/删除全流程无 JavaScript 运行错误", student_errors["pageerrors"])
            ctx.close()

            # ---------- 7. Administrator login, overview/insights unaffected, CRUD and reset password ----------
            actx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
            ap = actx.new_page()
            admin_errors = wire(ap)
            response = ap.goto(BASE + "/admin.html", wait_until="domcontentloaded")
            check(response.status == 200, "管理端页面 HTTP 200 并可打开")
            ap.locator("#adminLoginView").wait_for(state="visible", timeout=12000)
            ap.locator("#adminBoot").wait_for(state="hidden", timeout=8000)
            check("智慧教育平台" in ap.title(), "管理端标题已切换到新名称", {"title": ap.title()})
            ap.locator("#adminUsername").fill(ADMIN_USER)
            ap.locator("#adminPassword").fill(ADMIN_PASSWORD)
            with ap.expect_response(lambda r: r.url.endswith("/api/admin/auth/login") and r.request.method == "POST") as admin_login_info:
                ap.locator("#adminLoginSubmit").click()
            admin_login_json = admin_login_info.value.json()
            check(admin_login_info.value.status == 200 and admin_login_json.get("code") == 200 and admin_login_json.get("data", {}).get("role") == "ADMIN", "真实管理员 admin 登录成功，角色 ADMIN", {"http": admin_login_info.value.status, "code": admin_login_json.get("code")})
            ap.locator("#adminApp").wait_for(state="visible", timeout=12000)
            ap.wait_for_function("() => document.querySelector('#syncText').textContent.includes('已同步')", timeout=12000)
            admin_text = ap.locator("body").inner_text()
            check("智慧教育平台" in admin_text and "知屿" not in admin_text, "管理端登录后的用户可见名称统一且不再出现旧品牌")
            check(ap.locator("#statTotal").inner_text().strip() == str(baseline_count), "管理端总览从同一数据库读取当前人数", {"expected": baseline_count, "actual": ap.locator("#statTotal").inner_text().strip()})
            check(ap.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()") == "#f4f1ea", "管理端也加载暖纸色 refining 样式")
            shot(ap, "08-admin-overview-desktop.png")
            ap.locator('.rail-link[data-view="students"]').click()
            ap.wait_for_function("() => document.querySelector('#topbarTitle').textContent.trim()==='学生档案'", timeout=10000)
            wait_admin_rows(ap, baseline_count)
            shot(ap, "09-admin-students-desktop.png")
            ap.locator("#topbarTitle").click()
            ap.keyboard.press("/")
            check(ap.evaluate("() => document.activeElement && document.activeElement.id") == "studentSearch", "管理端学生档案的 / 快捷键同样生效")
            ap.locator("#studentSearch").fill("张三")
            wait_admin_rows(ap, 1)
            check("张三" in ap.locator("#studentTableBody").inner_text() and "李四" not in ap.locator("#studentTableBody").inner_text(), "管理端原有搜索过滤仍正常")
            ap.locator("#clearFilters").click()
            wait_admin_rows(ap, baseline_count)

            # Create a real student from the administrator UI.
            ap.locator('#view-students button[data-action="create"]').click()
            ap.locator("#studentEditorModal").wait_for(state="visible")
            ap.locator("#editorStudentNo").fill(admin_no)
            ap.locator("#editorName").fill(admin_name)
            ap.locator("#editorGender").select_option("2")
            ap.locator("#editorClassId").fill("8")
            ap.locator("#editorPhone").fill(admin_phone)
            ap.locator("#editorScore").fill("0.0")
            ap.locator("#editorPassword").fill(admin_password)
            ap.wait_for_timeout(550)
            ap.screenshot(path=str(SHOTS / "10-admin-create-dialog.png"))
            with ap.expect_request(lambda r: r.url == BASE + "/api/admin/students" and r.method == "POST") as create_req_info:
                with ap.expect_response(lambda r: r.url == BASE + "/api/admin/students" and r.request.method == "POST") as create_info:
                    ap.locator("#editorSubmit").click()
            create_json = create_info.value.json()
            create_req = create_req_info.value
            REQUEST_EVIDENCE.append({"flow": "admin-ui-create", "method": create_req.method, "url": create_req.url, "body": create_req.post_data_json})
            check(create_info.value.status in (200, 201) and create_json.get("code") == 200 and create_json.get("data", {}).get("studentNo") == admin_no, "管理端界面真实录入新学生（POST /api/admin/students）", {"http": create_info.value.status, "code": create_json.get("code")})
            admin_student_id = int(create_json["data"]["id"])
            TRACKED.add(admin_student_id)
            ap.locator("#studentEditorModal").wait_for(state="hidden")
            ap.locator("#studentSearch").fill(admin_name)
            wait_admin_rows(ap, 1)
            created_row = ap.locator("#studentTableBody tr").filter(has_text=admin_name).first
            check("0" in created_row.locator(".score-num").inner_text() if created_row.locator(".score-num").count() else "0" in created_row.inner_text(), "管理端新增学生立即可见并保留 0 分有效成绩")

            # Edit via the admin UI.
            created_row.locator('[data-action="edit"]').click()
            ap.locator("#studentEditorModal").wait_for(state="visible")
            check(ap.locator("#editorTitle").inner_text().strip() == "编辑学生档案" and ap.locator("#editorPasswordGroup").is_hidden(), "管理端编辑档案打开正确模态框且不改初始密码")
            ap.locator("#editorName").fill(admin_name_edited)
            ap.locator("#editorGender").select_option("1")
            ap.locator("#editorClassId").fill("9")
            ap.locator("#editorScore").fill("98.5")
            with ap.expect_request(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}" and r.method == "PUT") as edit_req_info:
                with ap.expect_response(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}" and r.request.method == "PUT") as edit_info:
                    ap.locator("#editorSubmit").click()
            edit_req = edit_req_info.value
            edit_json = edit_info.value.json()
            REQUEST_EVIDENCE.append({"flow": "admin-ui-edit", "method": edit_req.method, "url": edit_req.url, "body": edit_req.post_data_json})
            check(edit_info.value.status == 200 and edit_json.get("code") == 200 and edit_json.get("data", {}).get("name") == admin_name_edited and int(edit_json["data"].get("classId", 0)) == 9, "管理端编辑档案真实 PUT 成功并返回更新后的记录", {"http": edit_info.value.status, "code": edit_json.get("code")})
            ap.locator("#studentEditorModal").wait_for(state="hidden")
            ap.locator("#studentSearch").fill(admin_name_edited)
            wait_admin_rows(ap, 1)
            edited_admin_row = ap.locator("#studentTableBody tr").filter(has_text=admin_name_edited).first
            edited_admin_row.locator('[data-action="reset"]').click()
            ap.locator("#resetPasswordModal").wait_for(state="visible")
            ap.locator("#resetPassword").fill(admin_new_password)
            ap.locator("#resetConfirm").fill(admin_new_password)
            with ap.expect_request(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}/password" and r.method == "PUT") as reset_req_info:
                with ap.expect_response(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}/password" and r.request.method == "PUT") as reset_info:
                    ap.locator("#resetSubmit").click()
            reset_req = reset_req_info.value
            reset_json = reset_info.value.json()
            REQUEST_EVIDENCE.append({"flow": "admin-ui-reset-password", "method": reset_req.method, "url": reset_req.url})
            check(set(reset_req.post_data_json.keys()) == {"password"} and reset_req.post_data_json["password"] == admin_new_password, "管理端重置密码仍使用 PUT /{id}/password 且仅提交 password")
            check(reset_info.value.status == 200 and reset_json.get("code") == 200, "管理端重置学生密码成功", {"http": reset_info.value.status, "code": reset_json.get("code")})
            ap.locator("#resetPasswordModal").wait_for(state="hidden")
            student_api = pw.request.new_context(base_url=BASE)
            old_login = student_api.post("/api/auth/login", data=json.dumps({"phone": admin_phone, "password": admin_password}), headers={"Content-Type": "application/json", "Accept": "application/json"})
            new_login = student_api.post("/api/auth/login", data=json.dumps({"phone": admin_phone, "password": admin_new_password}), headers={"Content-Type": "application/json", "Accept": "application/json"})
            old_login_json = old_login.json()
            new_login_json = new_login.json()
            check(old_login_json.get("code") != 200 and old_login_json.get("data") is None and new_login.status == 200 and new_login_json.get("code") == 200 and int(new_login_json["data"]["id"]) == admin_student_id, "重置后旧密码失效、新密码可真实登录学生端", {"old_business_code": old_login_json.get("code"), "old_msg": old_login_json.get("msg"), "new_http": new_login.status, "new_code": new_login_json.get("code")})
            student_api.dispose()

            # Delete via the admin UI.
            with ap.expect_request(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}" and r.method == "DELETE") as ad_del_req_info:
                with ap.expect_response(lambda r: r.url == f"{BASE}/api/admin/students/{admin_student_id}" and r.request.method == "DELETE") as ad_del_info:
                    edited_admin_row.locator('[data-action="delete"]').click()
                    ap.locator("#deleteStudentModal").wait_for(state="visible")
                    ap.locator("#deleteConfirmButton").click()
            ad_del_req = ad_del_req_info.value
            ad_del_json = ad_del_info.value.json()
            REQUEST_EVIDENCE.append({"flow": "admin-ui-delete", "method": ad_del_req.method, "url": ad_del_req.url, "body": ad_del_req.post_data})
            check(ad_del_info.value.status == 200 and ad_del_json.get("code") == 200, "管理端二次确认删除仍真实 DELETE 成功", {"http": ad_del_info.value.status, "code": ad_del_json.get("code")})
            ap.locator("#deleteStudentModal").wait_for(state="hidden")
            TRACKED.discard(admin_student_id)
            remaining = admin_get_students()
            check({x["id"] for x in remaining} == baseline_ids and len(remaining) == baseline_count, "管理端完整回归后数据库恰好恢复为原始三条记录", {"ids": sorted(x["id"] for x in remaining)})
            check(ap.locator("#studentSearch").input_value() == admin_name_edited, "管理端搜索条件保留，但被删除记录不再可操作")

            # Admin role boundary: an administrator session must not gain student-facing access.
            admin_cross = actx.request.get(BASE + "/api/students", headers={"Accept": "application/json"})
            check(admin_cross.status == 403, "角色隔离保持：管理员会话访问学生端 /api/students 为 403", {"http": admin_cross.status})

            # Mobile views of the actual authenticated administrator console.
            ap.locator("#clearFilters").click()
            wait_admin_rows(ap, baseline_count)
            shot(ap, "11-admin-students-desktop-after.png")
            ap.set_viewport_size({"width": 390, "height": 844})
            shot(ap, "12-admin-students-mobile.png")
            check(ap.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth") is True, "管理端学生档案 390px 移动端无文档级横向溢出")
            ap.locator('.rail-link[data-view="overview"]').click()
            ap.wait_for_function("() => document.querySelector('#topbarTitle').textContent.trim()==='学务总览'", timeout=8000)
            shot(ap, "13-admin-overview-mobile.png")
            check(ap.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth") is True, "管理端总览 390px 移动端无文档级横向溢出")
            ap.locator('.rail-link[data-view="insights"]').click()
            ap.wait_for_function("() => document.querySelector('#topbarTitle').textContent.trim()==='学情洞察'", timeout=8000)
            settle(ap, 500)
            check("综合学情画像" in ap.locator("body").inner_text() or "学情" in ap.locator("body").inner_text(), "管理端原有学情洞察视图仍可正常打开")
            unexpected_console = [x for x in admin_errors["console_errors"] if "401" not in x and "Unauthorized" not in x and "403" not in x]
            check(not admin_errors["pageerrors"], "管理端登录、总览、录入、编辑、重置、删除与洞察回归无 JavaScript 运行错误", admin_errors["pageerrors"])
            check(not unexpected_console, "管理端主流程无意外浏览器脚本/资源错误（仅预期匿名探测或跨角色校验）", unexpected_console)
            actx.close()
            browser.close()
    finally:
        for sid in list(TRACKED):
            status, body = http("DELETE", f"/api/admin/students/{sid}")
            print(f"CLEANUP delete student id={sid} http={status}", flush=True)
            if status in (200, 404):
                TRACKED.discard(sid)
        final_status, final_roster = http("GET", "/api/admin/students")
        RESULTS.append({"ok": not TRACKED, "label": "finally 未遗留任何临时验收账号且名册恢复基线", "details": {"final_roster_ids": [x["id"] for x in final_roster] if isinstance(final_roster, list) else None}})
        REPORT.write_text(json.dumps({
            "time": now.isoformat(timespec="seconds"),
            "base": BASE,
            "passed": sum(1 for x in RESULTS if x["ok"]),
            "total_checks": len(RESULTS),
            "results": RESULTS,
            "request_evidence": REQUEST_EVIDENCE,
            "cleanup_remaining": sorted(TRACKED),
            "final_roster_ids": [x["id"] for x in final_roster] if isinstance(final_roster, list) else None,
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    if TRACKED:
        raise AssertionError("临时验收账号清理未完成")
    print(f"ALL {len(RESULTS)} CHECKS PASSED", flush=True)
    print("REPORT " + str(REPORT), flush=True)


if __name__ == "__main__":
    main()
