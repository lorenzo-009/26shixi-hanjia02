package com.practice.platform.service;

import com.practice.platform.common.ApiException;
import com.practice.platform.dto.StudentSaveDTO;
import com.practice.platform.entity.Student;
import com.practice.platform.mapper.StudentMapper;
import com.practice.platform.vo.StudentVO;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.regex.Pattern;

/**
 * 学务数据读取与管理员维护。所有返回值均为不含密码哈希的 VO。
 */
@Service
public class StudentService {

    private static final Pattern PHONE_PATTERN = Pattern.compile("^[0-9+][0-9 +-]{4,19}$");

    private final StudentMapper studentMapper;
    private final PasswordEncoder passwordEncoder;

    public StudentService(StudentMapper studentMapper, PasswordEncoder passwordEncoder) {
        this.studentMapper = studentMapper;
        this.passwordEncoder = passwordEncoder;
    }

    public List<StudentVO> listAll() {
        return studentMapper.findAll().stream().map(this::toVO).toList();
    }

    public StudentVO getById(Integer id) {
        return toVO(requireStudent(id));
    }

    @Transactional
    public StudentVO create(StudentSaveDTO dto) {
        Student student = new Student();
        applyAndValidate(dto, student, null);

        if (studentMapper.findByStudentNo(student.getStudentNo()) != null) {
            throw new ApiException(409, "学号已存在");
        }
        ensurePhoneAvailable(student.getPhone(), null);

        if (dto.getPassword() != null && !dto.getPassword().isBlank()) {
            validateNewPassword(dto.getPassword());
            student.setPassword(passwordEncoder.encode(dto.getPassword()));
        }

        studentMapper.insert(student);
        return toVO(student);
    }

    @Transactional
    public StudentVO update(Integer id, StudentSaveDTO dto) {
        Student existing = requireStudent(id);
        applyAndValidate(dto, existing, id);

        Student sameNumber = studentMapper.findByStudentNo(existing.getStudentNo());
        if (sameNumber != null && !sameNumber.getId().equals(id)) {
            throw new ApiException(409, "学号已被其他学生使用");
        }
        ensurePhoneAvailable(existing.getPhone(), id);

        // 普通资料编辑不接触 password，避免空值覆盖学生现有登录凭据。
        studentMapper.update(existing);
        return toVO(existing);
    }

    @Transactional
    public void delete(Integer id) {
        requireStudent(id);
        studentMapper.deleteById(id);
    }

    @Transactional
    public void resetPassword(Integer id, String rawPassword) {
        requireStudent(id);
        validateNewPassword(rawPassword);
        studentMapper.updatePassword(id, passwordEncoder.encode(rawPassword));
    }

    private Student requireStudent(Integer id) {
        if (id == null) {
            throw new ApiException(404, "学生记录不存在");
        }
        Student student = studentMapper.findById(id);
        if (student == null) {
            throw new ApiException(404, "学生记录不存在或已被删除");
        }
        return student;
    }

    private void applyAndValidate(StudentSaveDTO dto, Student target, Integer editingId) {
        if (dto == null) {
            throw new ApiException(400, "请填写学生档案");
        }

        String studentNo = requiredText(dto.getStudentNo(), "学号", 32);
        String name = requiredText(dto.getName(), "姓名", 64);
        if (dto.getGender() == null || (dto.getGender() != 1 && dto.getGender() != 2)) {
            throw new ApiException(400, "请选择有效的性别");
        }
        if (dto.getClassId() == null || dto.getClassId() < 1 || dto.getClassId() > 9999) {
            throw new ApiException(400, "班级编号需为 1–9999 的整数");
        }

        String phone = dto.getPhone() == null ? null : dto.getPhone().trim();
        if (phone != null && phone.isEmpty()) {
            phone = null;
        }
        if (phone != null && !PHONE_PATTERN.matcher(phone).matches()) {
            throw new ApiException(400, "联系电话需为 5–20 位，可包含数字、+、空格或短横线");
        }

        Float score = dto.getScore();
        if (score != null && (!Float.isFinite(score) || score < 0F || score > 100F)) {
            throw new ApiException(400, "成绩需在 0–100 分之间，留空表示暂无成绩");
        }

        target.setStudentNo(studentNo);
        target.setName(name);
        target.setGender(dto.getGender());
        target.setClassId(dto.getClassId());
        target.setPhone(phone);
        target.setScore(score);
    }

    private void ensurePhoneAvailable(String phone, Integer editingId) {
        if (!StringUtils.hasText(phone)) {
            return;
        }
        boolean occupied = studentMapper.findByPhone(phone).stream()
                .anyMatch(item -> editingId == null || !item.getId().equals(editingId));
        if (occupied) {
            throw new ApiException(409, "联系电话已被其他学生使用");
        }
    }

    private String requiredText(String value, String label, int maxLength) {
        String text = value == null ? "" : value.trim();
        if (text.isEmpty()) {
            throw new ApiException(400, label + "不能为空");
        }
        if (text.length() > maxLength) {
            throw new ApiException(400, label + "最多 " + maxLength + " 个字符");
        }
        return text;
    }

    private void validateNewPassword(String password) {
        if (!StringUtils.hasText(password) || password.length() < 8 || password.length() > 64) {
            throw new ApiException(400, "登录密码需为 8–64 个字符");
        }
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
