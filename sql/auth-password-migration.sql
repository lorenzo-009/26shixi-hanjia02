-- 仅用于已经执行过旧版 student-demo.sql 的数据库；新库直接执行 student-demo.sql 即可。
-- 登录密码保存为 BCrypt 哈希，历史演示学生没有密码，不能直接登录。
USE practice_lab;

ALTER TABLE t_student
    ADD COLUMN password VARCHAR(100) NULL COMMENT '登录密码（BCrypt 哈希）' AFTER score;
