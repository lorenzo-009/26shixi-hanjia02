package com.practice.platform.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;

/**
 * 公开登录、注册与练习页面；保留学生管理接口的 HTTP Basic 保护。
 * 注册密码只以 BCrypt 哈希保存。
 */
@Configuration
@EnableWebSecurity
public class InterceptorSecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        AuthenticationEntryPoint jsonUnauthorized = (request, response, exception) -> {
            response.setStatus(jakarta.servlet.http.HttpServletResponse.SC_UNAUTHORIZED);
            response.setCharacterEncoding("UTF-8");
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"code\":401,\"msg\":\"未登录或登录已过期\"}");
        };
        AccessDeniedHandler jsonForbidden = (request, response, exception) -> {
            response.setStatus(jakarta.servlet.http.HttpServletResponse.SC_FORBIDDEN);
            response.setCharacterEncoding("UTF-8");
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"code\":403,\"msg\":\"当前身份无权访问该功能\"}");
        };
        http.csrf(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                // 认证入口只返回 JSON 401，不向浏览器发出 WWW-Authenticate 质询；
                // 避免管理端首次核验会话时被浏览器原生 Basic 登录框阻塞。
                // 直接调用管理接口的客户端仍可主动携带 Authorization: Basic。
                .httpBasic(basic -> basic.authenticationEntryPoint(jsonUnauthorized))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint(jsonUnauthorized)
                        .accessDeniedHandler(jsonForbidden))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/**", "/api/admin/auth/login",
                                "/login.html", "/students.html", "/admin.html", "/error").permitAll()
                        // 学务台（学生会话）可维护名册档案。只放行后端实际提供的两个 REST 写入口，
                        // 且只匹配单段 {id}；新增、单项查询、密码重置及 /api/admin 的其余接口仍仅管理员可用。
                        .requestMatchers(HttpMethod.PUT, "/api/admin/students/*").hasAnyRole("ADMIN", "STUDENT")
                        .requestMatchers(HttpMethod.DELETE, "/api/admin/students/*").hasAnyRole("ADMIN", "STUDENT")
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/students/**").hasRole("STUDENT")
                        .anyRequest().permitAll());
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * 管理员仍使用 application 启动参数配置的 HTTP Basic 账号。
     * 显式编码口令，避免自定义 BCryptPasswordEncoder 把 Boot 自动配置的明文口令判为无效。
     * 学生会话由 AuthController 在登录或注册成功后建立。
     */
    @Bean
    public UserDetailsService userDetailsService(SecurityProperties properties,
                                                  PasswordEncoder passwordEncoder) {
        SecurityProperties.User admin = properties.getUser();
        return new InMemoryUserDetailsManager(User.withUsername(admin.getName())
                .password(passwordEncoder.encode(admin.getPassword()))
                .roles("ADMIN")
                .build());
    }
}
