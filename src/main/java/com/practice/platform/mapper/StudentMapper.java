package com.practice.platform.mapper;

import com.practice.platform.entity.Student;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface StudentMapper {

    List<Student> findAll();

    Student findByStudentNo(@Param("studentNo") String studentNo);

    Student findById(@Param("id") Integer id);

    List<Student> findByPhone(@Param("phone") String phone);

    int insert(Student student);

    int update(Student student);

    int deleteById(@Param("id") Integer id);

    int updatePassword(@Param("id") Integer id, @Param("password") String password);
}
