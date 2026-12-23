package com.practice.platform.common;

/**
 * 管理接口的业务异常，携带可直接用于 HTTP 响应的状态码。
 */
public class ApiException extends RuntimeException {

    private final int status;

    public ApiException(int status, String message) {
        super(message);
        this.status = status;
    }

    public int getStatus() {
        return status;
    }
}
