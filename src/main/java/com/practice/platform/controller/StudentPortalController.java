package com.practice.platform.controller;

import com.practice.platform.service.StudentService;
import com.practice.platform.vo.StudentVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 已登录学生查看名册的只读接口，与 /api/admin/** 的管理员权限彻底分离。
 */
@RestController
@RequestMapping("/api/students")
public class StudentPortalController {

    private final StudentService studentService;

    public StudentPortalController(StudentService studentService) {
        this.studentService = studentService;
    }

    @GetMapping
    public List<StudentVO> listForStudent() {
        return studentService.listAll();
    }
}
