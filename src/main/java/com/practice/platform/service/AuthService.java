package com.practice.platform.service;

import com.practice.platform.dto.LoginDTO;
import com.practice.platform.dto.RegisterDTO;
import com.practice.platform.entity.Student;
import com.practice.platform.mapper.StudentMapper;
import com.practice.platform.vo.StudentVO;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.List;

/**
 * 登录注册最小闭环：
 * 注册只收学生编号、手机号、密码；登录用手机号和密码。
 * 先不加格式验证，只检查编号和手机号非空、唯一。
 */
@Service
public class AuthService {

    private final StudentMapper studentMapper;
    private final PasswordEncoder passwordEncoder;

    public AuthService(StudentMapper studentMapper, PasswordEncoder passwordEncoder) {
        this.studentMapper = studentMapper;
        this.passwordEncoder = passwordEncoder;
    }

    public StudentVO register(RegisterDTO dto) {
        String studentNo = trim(dto.getStudentNo());
        String phone = trim(dto.getPhone());
        String password = dto.getPassword();

        if (!StringUtils.hasText(studentNo)) {
            throw new IllegalArgumentException("学生编号不能为空");
        }
        if (!StringUtils.hasText(phone)) {
            throw new IllegalArgumentException("手机号不能为空");
        }
        if (!StringUtils.hasText(password)) {
            throw new IllegalArgumentException("密码不能为空");
        }
        if (studentMapper.findByStudentNo(studentNo) != null) {
            throw new IllegalArgumentException("学生编号已存在");
        }
        if (!studentMapper.findByPhone(phone).isEmpty()) {
            throw new IllegalArgumentException("手机号已存在");
        }

        Student student = new Student();
        student.setStudentNo(studentNo);
        student.setPhone(phone);
        student.setPassword(passwordEncoder.encode(password));
        // 练习表其它字段目前仍是必填，先给默认值，保证能插入成功
        student.setName(studentNo);
        student.setGender(1);
        student.setClassId(1);
        student.setScore(0F);
        studentMapper.insert(student);
        return toVO(student);
    }

    public StudentVO login(LoginDTO dto) {
        String phone = trim(dto.getPhone());
        String password = dto.getPassword();

        if (!StringUtils.hasText(phone)) {
            throw new IllegalArgumentException("手机号不能为空");
        }
        if (!StringUtils.hasText(password)) {
            throw new IllegalArgumentException("密码不能为空");
        }

        List<Student> students = studentMapper.findByPhone(phone);
        if (students.isEmpty()) {
            throw new IllegalArgumentException("手机号或密码错误");
        }

        // 历史数据中手机号可能重复，逐个校验 BCrypt 哈希；未设置密码的旧数据不能登录。
        for (Student student : students) {
            String encodedPassword = student.getPassword();
            if (StringUtils.hasText(encodedPassword) && passwordEncoder.matches(password, encodedPassword)) {
                return toVO(student);
            }
        }
        throw new IllegalArgumentException("手机号或密码错误");
    }

    private String trim(String value) {
        return value == null ? null : value.trim();
    }

    private StudentVO toVO(Student student) {
        StudentVO vo = new StudentVO();
        vo.setId(student.getId());
        vo.setStudentNo(student.getStudentNo());
        vo.setName(student.getName());
        vo.setGender(student.getGender());
        vo.setClassId(student.getClassId());
        vo.setPhone(student.getPhone());
        vo.setScore(student.getScore());
        vo.setHasPassword(StringUtils.hasText(student.getPassword()));
        return vo;
    }
}
