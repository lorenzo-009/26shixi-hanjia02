package com.practice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.practice.platform.entity.Student;
import com.practice.platform.mapper.StudentMapper;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

/**
 * 管理后台真实 MySQL 集成闭环：会话登录、角色隔离、档案增改删、凭据重置。
 * 所有写操作都在测试事务中，结束后回滚。
 */
@SpringBootTest(properties = {
        "spring.security.user.name=practice",
        "spring.security.user.password=StudentDemo2026"
})
@AutoConfigureMockMvc
@Transactional
@Rollback
class AdminManagementIntegrationTests {

    private static final String ADMIN_USERNAME = "practice";
    private static final String ADMIN_PASSWORD = "StudentDemo2026";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private StudentMapper studentMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void adminSessionIsSeparateFromStudentSessionAndRevokedOnLogout() throws Exception {
        mockMvc.perform(get("/admin.html"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(401));

        mockMvc.perform(post("/api/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("username", ADMIN_USERNAME, "password", "wrong-password"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(401))
                .andExpect(jsonPath("$.msg").value("管理员账号或密码错误"));

        MockHttpSession session = adminLogin();
        mockMvc.perform(get("/api/admin/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.username").value(ADMIN_USERNAME))
                .andExpect(jsonPath("$.data.role").value("ADMIN"))
                .andExpect(jsonPath("$.data.password").doesNotExist());
        mockMvc.perform(get("/api/admin/students").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].studentNo").value("20261222001"))
                .andExpect(jsonPath("$[0].hasPassword").value(false))
                .andExpect(jsonPath("$[*].password").doesNotExist());
        // 管理员会话也不能代替学生进入学生端。
        mockMvc.perform(get("/api/students").session(session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(403));

        mockMvc.perform(post("/api/admin/auth/logout").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));
        assertThat(session.isInvalid()).isTrue();
        mockMvc.perform(get("/api/admin/auth/me").session(session))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createUpdateResetAndDeleteStudentKeepsCredentialsSafeAndAuditable() throws Exception {
        MockHttpSession adminSession = adminLogin();
        String suffix = Long.toString(System.currentTimeMillis(), 36);
        String studentNo = "MG" + suffix;
        String phone = "137" + Long.toString(System.currentTimeMillis()).substring(5);
        String originalPassword = "Temp#Admin2026";

        Map<String, Object> createBody = new java.util.LinkedHashMap<>();
        createBody.put("studentNo", studentNo);
        createBody.put("name", "管理接口测试生");
        createBody.put("gender", 2);
        createBody.put("classId", 2);
        createBody.put("phone", phone);
        createBody.put("score", 85.5);
        createBody.put("password", originalPassword);

        MvcResult created = mockMvc.perform(post("/api/admin/students")
                        .session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(createBody)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.studentNo").value(studentNo))
                .andExpect(jsonPath("$.data.name").value("管理接口测试生"))
                .andExpect(jsonPath("$.data.hasPassword").value(true))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andReturn();
        String responseText = created.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(responseText).doesNotContain(originalPassword).doesNotContain("$2");
        int id = objectMapper.readTree(responseText).path("data").path("id").asInt();

        Student saved = studentMapper.findById(id);
        assertThat(saved).isNotNull();
        assertThat(saved.getPassword()).startsWith("$2").isNotEqualTo(originalPassword);
        assertThat(passwordEncoder.matches(originalPassword, saved.getPassword())).isTrue();
        assertThat(saved.getScore()).isEqualTo(85.5F);

        // 新建学生立即可通过真实学生登录入口登录；学生仍不可新增档案、读取管理端单项或重置密码。
        MockHttpSession studentSession = studentLogin(phone, originalPassword);
        mockMvc.perform(get("/api/students").session(studentSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.studentNo == '" + studentNo + "')]").exists());
        mockMvc.perform(post("/api/admin/students").session(studentSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(createBody)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/students/" + id).session(studentSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/admin/students/" + id + "/password").session(studentSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("password", "StudentCannotReset#2026"))))
                .andExpect(status().isForbidden());

        Map<String, Object> updateBody = new java.util.LinkedHashMap<>(createBody);
        updateBody.put("name", "管理接口测试生·改");
        updateBody.put("classId", 3);
        updateBody.put("score", null);
        updateBody.remove("password");
        mockMvc.perform(put("/api/admin/students/" + id)
                        .session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(updateBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("管理接口测试生·改"))
                .andExpect(jsonPath("$.data.classId").value(3))
                .andExpect(jsonPath("$.data.score").isEmpty())
                .andExpect(jsonPath("$.data.hasPassword").value(true));
        // 普通编辑不改动密码，原密码仍可登录。
        studentLogin(phone, originalPassword);

        mockMvc.perform(put("/api/admin/students/" + id + "/password")
                        .session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("password", "short"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.msg").value("登录密码需为 8–64 个字符"));
        String nextPassword = "Renewed#2026";
        mockMvc.perform(put("/api/admin/students/" + id + "/password")
                        .session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("password", nextPassword))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.msg").value("登录密码已重置"));
        Student rotated = studentMapper.findById(id);
        assertThat(rotated.getPassword()).startsWith("$2").isNotEqualTo(nextPassword);
        assertThat(passwordEncoder.matches(originalPassword, rotated.getPassword())).isFalse();
        assertThat(passwordEncoder.matches(nextPassword, rotated.getPassword())).isTrue();

        mockMvc.perform(delete("/api/admin/students/" + id).session(adminSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.msg").value("学生档案已删除"));
        assertThat(studentMapper.findById(id)).isNull();
        mockMvc.perform(get("/api/admin/students/" + id).session(adminSession))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(404));
        mockMvc.perform(delete("/api/admin/students/" + id).session(adminSession))
                .andExpect(status().isNotFound());
    }

    @Test
    void adminValidationRejectsMalformedAndDuplicateRecordsWithoutMutation() throws Exception {
        MockHttpSession adminSession = adminLogin();
        int before = studentMapper.findAll().size();

        List<Map<String, Object>> invalidBodies = List.of(
                Map.of("studentNo", "", "name", "空学号", "gender", 1, "classId", 1),
                Map.of("studentNo", "VAL001", "name", "坏性别", "gender", 9, "classId", 1),
                Map.of("studentNo", "VAL002", "name", "坏班级", "gender", 1, "classId", 0),
                Map.of("studentNo", "VAL003", "name", "负分", "gender", 1, "classId", 1, "score", -0.1),
                Map.of("studentNo", "VAL004", "name", "超分", "gender", 1, "classId", 1, "score", 100.1),
                Map.of("studentNo", "VAL005", "name", "坏电话", "gender", 1, "classId", 1, "phone", "abc"),
                Map.of("studentNo", "VAL006", "name", "弱初始密码", "gender", 1, "classId", 1, "password", "1234")
        );
        for (Map<String, Object> body : invalidBodies) {
            mockMvc.perform(post("/api/admin/students").session(adminSession)
                            .contentType(MediaType.APPLICATION_JSON).content(json(body)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(400));
        }

        Map<String, Object> duplicate = new java.util.LinkedHashMap<>();
        duplicate.put("studentNo", "20261222001");
        duplicate.put("name", "重复学号");
        duplicate.put("gender", 1);
        duplicate.put("classId", 1);
        mockMvc.perform(post("/api/admin/students").session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(duplicate)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(409))
                .andExpect(jsonPath("$.msg").value("学号已存在"));

        Student zhang = studentMapper.findByStudentNo("20261222001");
        duplicate.put("studentNo", "FREE-NO-001");
        duplicate.put("phone", zhang.getPhone());
        mockMvc.perform(post("/api/admin/students").session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(duplicate)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.msg").value("联系电话已被其他学生使用"));

        // 编辑唯一性：保留自己的电话/学号可以保存，改成别人的则拒绝。
        Map<String, Object> selfUpdate = new java.util.LinkedHashMap<>();
        selfUpdate.put("studentNo", zhang.getStudentNo());
        selfUpdate.put("name", "张三");
        selfUpdate.put("gender", zhang.getGender());
        selfUpdate.put("classId", zhang.getClassId());
        selfUpdate.put("phone", zhang.getPhone());
        selfUpdate.put("score", zhang.getScore().doubleValue());
        mockMvc.perform(put("/api/admin/students/" + zhang.getId()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(selfUpdate)))
                .andExpect(status().isOk());
        selfUpdate.put("studentNo", "20261222002");
        mockMvc.perform(put("/api/admin/students/" + zhang.getId()).session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(selfUpdate)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.msg").value("学号已被其他学生使用"));

        assertThat(studentMapper.findAll()).hasSize(before);
        // 权限拒绝、校验失败与重复冲突都不产生新记录。
        Student unchanged = studentMapper.findByStudentNo("20261222001");
        assertThat(unchanged.getName()).isEqualTo("张三");
    }

    @Test
    void studentSessionCanUpdateAndDeleteRosterButCannotUseOtherAdminOperations() throws Exception {
        MockHttpSession adminSession = adminLogin();
        String suffix = Long.toString(System.nanoTime(), 36);
        String studentNo = "STU" + suffix;
        String phone = "136" + Long.toString(System.nanoTime()).substring(5);
        String originalPassword = "Roster#Write2026";

        Map<String, Object> createBody = new java.util.LinkedHashMap<>();
        createBody.put("studentNo", studentNo);
        createBody.put("name", "学务台维护测试生");
        createBody.put("gender", 1);
        createBody.put("classId", 1);
        createBody.put("phone", phone);
        createBody.put("score", 78.5);
        createBody.put("password", originalPassword);
        MvcResult created = mockMvc.perform(post("/api/admin/students")
                        .session(adminSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(createBody)))
                .andExpect(status().isCreated())
                .andReturn();
        int id = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .path("data").path("id").asInt();
        Student before = studentMapper.findById(id);
        assertThat(before).isNotNull();
        String originalHash = before.getPassword();

        Map<String, Object> updateBody = new java.util.LinkedHashMap<>();
        updateBody.put("studentNo", studentNo);
        updateBody.put("name", "学务台维护测试生·改");
        updateBody.put("gender", 2);
        updateBody.put("classId", 4);
        updateBody.put("phone", phone);
        updateBody.put("score", 93.25);

        // 未登录的两个写入口均拒绝，不能把权限放行给匿名请求。
        mockMvc.perform(put("/api/admin/students/" + id)
                        .contentType(MediaType.APPLICATION_JSON).content(json(updateBody)))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/admin/students/" + id))
                .andExpect(status().isUnauthorized());

        MockHttpSession studentSession = studentLogin(phone, originalPassword);
        mockMvc.perform(get("/api/admin/students").session(studentSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/students/" + id).session(studentSession))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/students").session(studentSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(createBody)))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/admin/students/" + id + "/password").session(studentSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("password", "StudentCannotReset#2026"))))
                .andExpect(status().isForbidden());

        // 学生端“修改”走真实 PUT /{id}；普通资料编辑保留既有密码和登录状态。
        mockMvc.perform(put("/api/admin/students/" + id).session(studentSession)
                        .contentType(MediaType.APPLICATION_JSON).content(json(updateBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.msg").value("学生档案已更新"))
                .andExpect(jsonPath("$.data.id").value(id))
                .andExpect(jsonPath("$.data.studentNo").value(studentNo))
                .andExpect(jsonPath("$.data.name").value("学务台维护测试生·改"))
                .andExpect(jsonPath("$.data.gender").value(2))
                .andExpect(jsonPath("$.data.classId").value(4))
                .andExpect(jsonPath("$.data.phone").value(phone))
                .andExpect(jsonPath("$.data.score").value(93.25))
                .andExpect(jsonPath("$.data.hasPassword").value(true))
                .andExpect(jsonPath("$.data.password").doesNotExist());
        Student edited = studentMapper.findById(id);
        assertThat(edited.getPassword()).isEqualTo(originalHash);
        assertThat(passwordEncoder.matches(originalPassword, edited.getPassword())).isTrue();
        // 已有学生会话可继续访问，原凭据也未因资料编辑而被改写。
        mockMvc.perform(get("/api/students").session(studentSession))
                .andExpect(status().isOk());
        MockHttpSession reLoginSession = studentLogin(phone, originalPassword);

        // 学生端“删除”走真实 DELETE /{id}，数据库记录确实移除；再次删除返回 404。
        mockMvc.perform(delete("/api/admin/students/" + id).session(reLoginSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.msg").value("学生档案已删除"));
        assertThat(studentMapper.findById(id)).isNull();
        mockMvc.perform(delete("/api/admin/students/" + id).session(studentSession))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(404));
    }

    private MockHttpSession adminLogin() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("username", ADMIN_USERNAME, "password", ADMIN_PASSWORD))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.role").value("ADMIN"))
                .andReturn();
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertThat(session).isNotNull();
        return session;
    }

    private MockHttpSession studentLogin(String phone, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("phone", phone, "password", password))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andReturn();
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertThat(session).isNotNull();
        return session;
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }
}
