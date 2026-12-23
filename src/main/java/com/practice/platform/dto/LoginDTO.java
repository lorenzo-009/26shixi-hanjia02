package com.practice.platform.dto;

import lombok.Data;

/**
 * 登录请求：手机号 + 密码。
 */
@Data
public class LoginDTO {

    private String phone;
    private String password;
}
