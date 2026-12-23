package com.practice.platform.dto;

import lombok.Data;

/**
 * 管理员新增或编辑学生时提交的完整档案。
 * password 只用于新增时设置可选的初始登录密码；编辑不会覆盖已有密码。
 */
@Data
public class StudentSaveDTO {
    private String studentNo;
    private String name;
    private Integer gender;
    private Integer classId;
    private String phone;
    private Float score;
    private String password;
}
