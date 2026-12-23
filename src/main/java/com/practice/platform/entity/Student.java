package com.practice.platform.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;

/**
 * 对应练习库 t_student 的一行。
 */
@Data
public class Student {

    private Integer id;
    private String studentNo;
    private String name;
    private Integer gender;
    private Integer classId;
    private String phone;
    private Float score;
    @JsonIgnore
    private String password;
}
