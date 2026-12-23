package com.practice.platform.controller;

import com.practice.platform.common.ApiException;
import com.practice.platform.common.Result;
import com.practice.platform.dto.AdminPasswordDTO;
import com.practice.platform.dto.StudentSaveDTO;
import com.practice.platform.service.StudentService;
import com.practice.platform.vo.StudentVO;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 管理员学生档案接口。访问控制由 Spring Security 的 ROLE_ADMIN 规则完成。
 * GET 集合保留原始数组契约，写操作统一返回 Result。
 */
@RestController
@RequestMapping("/api/admin/students")
public class StudentController {

    private final StudentService studentService;

    public StudentController(StudentService studentService) {
        this.studentService = studentService;
    }

    @GetMapping
    public List<StudentVO> listAll() {
        return studentService.listAll();
    }

    @GetMapping("/{id}")
    public StudentVO getById(@PathVariable Integer id) {
        return studentService.getById(id);
    }

    @PostMapping
    public ResponseEntity<Result<StudentVO>> create(@RequestBody StudentSaveDTO dto) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Result.ok("学生档案已创建", studentService.create(dto)));
    }

    @PutMapping("/{id}")
    public Result<StudentVO> update(@PathVariable Integer id, @RequestBody StudentSaveDTO dto) {
        return Result.ok("学生档案已更新", studentService.update(id, dto));
    }

    @PutMapping("/{id}/password")
    public Result<Void> resetPassword(@PathVariable Integer id, @RequestBody AdminPasswordDTO dto) {
        studentService.resetPassword(id, dto == null ? null : dto.getPassword());
        return Result.ok("登录密码已重置", null);
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Integer id) {
        studentService.delete(id);
        return Result.ok("学生档案已删除", null);
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Result<Void>> handleApiException(ApiException exception) {
        return ResponseEntity.status(exception.getStatus())
                .body(Result.fail(exception.getStatus(), exception.getMessage()));
    }
}
