-- 为“获取学生”示例准备的本地练习表；字段与 Student 实体和 StudentMapper.xml 对应。
CREATE TABLE IF NOT EXISTS practice_lab.t_student (
    id INT NOT NULL AUTO_INCREMENT COMMENT '主键',
    student_no VARCHAR(32) NOT NULL COMMENT '学号',
    name VARCHAR(64) NOT NULL COMMENT '姓名',
    gender TINYINT NULL COMMENT '性别',
    class_id INT NULL COMMENT '班级编号',
    phone VARCHAR(20) NULL COMMENT '联系电话',
    score FLOAT NULL COMMENT '成绩',
    password VARCHAR(100) NULL COMMENT '登录密码（BCrypt 哈希）',
    PRIMARY KEY (id),
    UNIQUE KEY uk_t_student_student_no (student_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='学生信息示例表';

-- 仅当表为空时放入两条演示数据，方便实际请求接口观察返回结果。
INSERT INTO practice_lab.t_student (student_no, name, gender, class_id, phone, score)
SELECT '20261222001', '张三', 1, 1, '13800000001', 92.5
WHERE NOT EXISTS (SELECT 1 FROM practice_lab.t_student);

INSERT INTO practice_lab.t_student (student_no, name, gender, class_id, phone, score)
SELECT '20261222002', '李四', 2, 1, '13800000002', 88.0
WHERE (SELECT COUNT(*) FROM practice_lab.t_student) = 1;
