package com.practice.platform.dto;

import lombok.Data;

/**
 * 注册请求。当前最小闭环只收学生编号、手机号、密码。
 * 先不加格式验证，只保证编号和手机号非空且唯一。
 */
@Data
public class RegisterDTO {

    private String studentNo;
    private String phone;
    private String password;
}
