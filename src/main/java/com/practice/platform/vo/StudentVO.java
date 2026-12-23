package com.practice.platform.vo;

import lombok.Data;

/**
 * 返回给学生看的学生信息，不包含密码。
 */
@Data
public class StudentVO {

    private Integer id;
    private String studentNo;
    private String name;
    private Integer gender;
    private Integer classId;
    private String phone;
    private Float score;
    /** 是否已设置可用的登录密码；只返回布尔值，绝不返回哈希。 */
    private Boolean hasPassword;
}
