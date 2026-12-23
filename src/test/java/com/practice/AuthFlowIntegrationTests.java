package com.practice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.practice.platform.entity.Student;
import com.practice.platform.mapper.StudentMapper;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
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
 * 认证闭环集成测试。使用真实数据库和 BCrypt，测试事务结束后回滚测试学生。
 */
@SpringBootTest(properties = {
        "spring.security.user.name=practice",
        "spring.security.user.password=StudentDemo2026"
})
@AutoConfigureMockMvc
@Transactional
@Rollback
class AuthFlowIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private StudentMapper studentMapper;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void registerLoginLogoutAndAdminDetectionWorkTogether() throws Exception {
        long suffix = System.currentTimeMillis();
        String studentNo = "IT" + Long.toString(suffix, 36);
        String phone = "139" + Long.toString(suffix).substring(6);
        String password = "Integration#2026";
        String requestBody = String.format(
                "{\"studentNo\":\"%s\",\"phone\":\"%s\",\"password\":\"%s\"}",
                studentNo, phone, password);

        MvcResult registered = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.msg").value("注册成功"))
                .andExpect(jsonPath("$.data.studentNo").value(studentNo))
                .andExpect(jsonPath("$.data.phone").value(phone))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andReturn();

        MockHttpSession registeredSession = (MockHttpSession) registered.getRequest().getSession(false);
        assertThat(registeredSession).isNotNull();
        assertThat(registered.getResponse().getContentAsString()).doesNotContain(password);

        mockMvc.perform(get("/api/students").session(registeredSession))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(studentNo)))
                .andExpect(content().string(org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.containsString("\"password\""))));
        mockMvc.perform(get("/api/admin/students").session(registeredSession))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(403));

        Student saved = studentMapper.findByStudentNo(studentNo);
        assertThat(saved).isNotNull();
        String hash = saved.getPassword();
        assertThat(hash).isNotEqualTo(password).startsWith("$2");
        assertThat(passwordEncoder.matches(password, hash)).isTrue();

        mockMvc.perform(post("/api/auth/logout").session(registeredSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));
        assertThat(registeredSession.isInvalid()).isTrue();

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format(
                                "{\"phone\":\"%s\",\"password\":\"wrong\"}", phone)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.msg").value("手机号或密码错误"))
                .andExpect(jsonPath("$.data").doesNotExist());

        MvcResult loggedIn = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format(
                                "{\"phone\":\"%s\",\"password\":\"%s\"}", phone, password)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.msg").value("登录成功"))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andReturn();

        MockHttpSession loginSession = (MockHttpSession) loggedIn.getRequest().getSession(false);
        assertThat(loginSession).isNotNull();
        assertThat(loginSession.getId()).isNotEqualTo(registeredSession.getId());

        mockMvc.perform(get("/api/students").session(loginSession))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(studentNo)));
        mockMvc.perform(get("/api/admin/students").session(loginSession))
                .andExpect(status().isForbidden());
    }

    @Test
    void duplicateRegistrationAndBusinessValidationAreRejected() throws Exception {
        long suffix = System.currentTimeMillis();
        String studentNo = "DU" + Long.toString(suffix, 36);
        String phone = "138" + Long.toString(suffix).substring(6);

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format(
                                "{\"studentNo\":\"%s\",\"phone\":\"%s\",\"password\":\"Demo#2026\"}",
                                studentNo, phone)))
                .andExpect(jsonPath("$.code").value(200));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format(
                                "{\"studentNo\":\"%s\",\"phone\":\"%s\",\"password\":\"Demo#2026\"}",
                                studentNo, "137" + phone.substring(3))))
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.msg").value("学生编号已存在"));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format(
                                "{\"studentNo\":\"%s\",\"phone\":\"%s\",\"password\":\"Demo#2026\"}",
                                "DX" + studentNo, phone)))
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.msg").value("手机号已存在"));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"studentNo\":\" \",\"phone\":\"13800000000\",\"password\":\"x\"}"))
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.msg").value("学生编号不能为空"));
    }

    @Test
    void adminEndpointRequiresBasicAuthenticationAndNeverExposesPasswords() throws Exception {
        String validAuthorization = "Basic " + Base64.getEncoder().encodeToString(
                "practice:StudentDemo2026".getBytes(StandardCharsets.UTF_8));
        String wrongAuthorization = "Basic " + Base64.getEncoder().encodeToString(
                "practice:wrong".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(get("/api/admin/students"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("WWW-Authenticate"))
                .andExpect(jsonPath("$.code").value(401));

        mockMvc.perform(get("/api/admin/students").header("Authorization", wrongAuthorization))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/admin/students").header("Authorization", validAuthorization))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].studentNo").value("20261222001"))
                .andExpect(jsonPath("$[0].password").doesNotExist())
                .andExpect(jsonPath("$[1].studentNo").value("20261222002"))
                .andExpect(jsonPath("$[1].password").doesNotExist());
    }
}
