package com.practice.platform.controller.auth;

import com.practice.platform.common.Result;
import com.practice.platform.dto.LoginDTO;
import com.practice.platform.dto.RegisterDTO;
import com.practice.platform.service.AuthService;
import com.practice.platform.vo.StudentVO;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 登录注册接口。成功后返回不含密码的学生信息，并建立同源页面可用的会话。
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final SecurityContextRepository securityContextRepository =
            new HttpSessionSecurityContextRepository();

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public Result<StudentVO> register(@RequestBody RegisterDTO dto,
                                      HttpServletRequest request,
                                      HttpServletResponse response) {
        try {
            StudentVO student = authService.register(dto);
            establishStudentSession(student, request, response);
            return Result.ok("注册成功", student);
        } catch (IllegalArgumentException e) {
            return Result.fail(e.getMessage());
        }
    }

    @PostMapping("/login")
    public Result<StudentVO> login(@RequestBody LoginDTO dto,
                                   HttpServletRequest request,
                                   HttpServletResponse response) {
        try {
            StudentVO student = authService.login(dto);
            establishStudentSession(student, request, response);
            return Result.ok("登录成功", student);
        } catch (IllegalArgumentException e) {
            return Result.fail(e.getMessage());
        }
    }

    @PostMapping("/logout")
    public Result<Void> logout(HttpServletRequest request) {
        jakarta.servlet.http.HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        return Result.ok("已退出登录", null);
    }

    /**
     * 仅用于学生访问学生列表的会话认证，不复用管理员 Basic 账号。
     * 会话 Cookie 由 Servlet 容器生成，后续请求无需由前端手动携带密码或令牌。
     */
    private void establishStudentSession(StudentVO student,
                                         HttpServletRequest request,
                                         HttpServletResponse response) {
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        UsernamePasswordAuthenticationToken authentication =
                UsernamePasswordAuthenticationToken.authenticated(
                        student.getStudentNo(),
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);
    }
}
