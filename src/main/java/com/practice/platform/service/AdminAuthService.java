package com.practice.platform.service;

import com.practice.platform.dto.AdminLoginDTO;
import com.practice.platform.vo.AdminSessionVO;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * 管理员账号来自启动配置，不存入学生表，也不复用学生会话。
 */
@Service
public class AdminAuthService {

    private final UserDetailsService userDetailsService;
    private final PasswordEncoder passwordEncoder;

    public AdminAuthService(UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        this.userDetailsService = userDetailsService;
        this.passwordEncoder = passwordEncoder;
    }

    public AdminSessionVO authenticate(AdminLoginDTO dto) {
        String username = dto == null || dto.getUsername() == null ? "" : dto.getUsername().trim();
        String password = dto == null || dto.getPassword() == null ? "" : dto.getPassword();
        if (username.isEmpty() || password.isEmpty()) {
            throw new IllegalArgumentException("请输入管理员账号和密码");
        }
        try {
            UserDetails admin = userDetailsService.loadUserByUsername(username);
            if (!passwordEncoder.matches(password, admin.getPassword())) {
                throw new IllegalArgumentException("管理员账号或密码错误");
            }
            return new AdminSessionVO(admin.getUsername(), "系统管理员", "ADMIN");
        } catch (IllegalArgumentException authenticationFailure) {
            throw authenticationFailure;
        } catch (RuntimeException authenticationFailure) {
            // 未知账号与错误密码使用同一外部提示。
            throw new IllegalArgumentException("管理员账号或密码错误");
        }
    }
}
