-- ============================================================
-- Oracle PL/SQL Analyzer 테스트 샘플 코드
-- 목적: 분석기의 모든 기능을 검증하기 위한 실무형 예제
-- 포함 항목:
--   PROCEDURE, FUNCTION, PACKAGE, TRIGGER
--   CURSOR, BULK COLLECT, FORALL
--   MERGE INTO, EXCEPTION 처리
--   Code Smell 패턴 (SELECT *, WHEN OTHERS THEN NULL 등)
-- ============================================================


-- ============================================================
-- 1. 복잡한 프로시저 — 급여 정산 처리
-- ============================================================
CREATE OR REPLACE PROCEDURE proc_salary_settlement (
    p_year       IN  NUMBER,
    p_month      IN  NUMBER,
    p_dept_id    IN  NUMBER DEFAULT NULL,
    p_result     OUT VARCHAR2
) AS

    -- 변수 선언
    v_total_cnt     NUMBER := 0;
    v_success_cnt   NUMBER := 0;
    v_fail_cnt      NUMBER := 0;
    v_total_amount  NUMBER := 0;
    v_bonus_rate    CONSTANT NUMBER := 0.08;
    v_max_overtime  CONSTANT NUMBER := 80;
    v_log_msg       VARCHAR2(4000);
    v_err_code      NUMBER;
    v_err_msg       VARCHAR2(2000);

    -- 커서 정의: 정산 대상 직원 목록
    CURSOR cur_target_emp IS
        SELECT  e.emp_id,
                e.emp_name,
                e.dept_id,
                e.base_salary,
                e.hire_date,
                NVL(a.overtime_hours, 0) AS overtime_hours,
                d.dept_name
        FROM    employees   e
        JOIN    departments d ON d.dept_id = e.dept_id
        LEFT JOIN attendance a ON a.emp_id = e.emp_id
                               AND a.work_year  = p_year
                               AND a.work_month = p_month
        WHERE   e.status = 'ACTIVE'
        AND     (p_dept_id IS NULL OR e.dept_id = p_dept_id)
        ORDER BY e.dept_id, e.emp_id;

    -- 레코드 타입
    TYPE t_settlement_rec IS RECORD (
        emp_id      employees.emp_id%TYPE,
        salary      NUMBER,
        overtime    NUMBER,
        deduction   NUMBER
    );
    TYPE t_settlement_tab IS TABLE OF t_settlement_rec INDEX BY PLS_INTEGER;
    v_settle_tab    t_settlement_tab;

BEGIN
    -- 정산 이력 초기화
    DELETE FROM salary_settlement_log
    WHERE  settle_year  = p_year
    AND    settle_month = p_month
    AND    (p_dept_id IS NULL OR dept_id = p_dept_id);

    -- 직원별 급여 정산 처리
    FOR rec IN cur_target_emp LOOP
        BEGIN
            v_total_cnt := v_total_cnt + 1;

            -- 잔업 한도 체크
            DECLARE
                v_actual_overtime NUMBER;
                v_overtime_pay    NUMBER;
                v_deduction       NUMBER := 0;
                v_net_salary      NUMBER;
            BEGIN
                v_actual_overtime := LEAST(rec.overtime_hours, v_max_overtime);
                v_overtime_pay    := v_actual_overtime * (rec.base_salary / 160) * 1.5;

                -- 지각/결근 공제 조회
                SELECT NVL(SUM(penalty_amount), 0)
                INTO   v_deduction
                FROM   attendance_penalty
                WHERE  emp_id     = rec.emp_id
                AND    penalty_year  = p_year
                AND    penalty_month = p_month;

                -- 보너스 계산 (5년 이상 근속자)
                IF MONTHS_BETWEEN(SYSDATE, rec.hire_date) >= 60 THEN
                    v_net_salary := rec.base_salary * (1 + v_bonus_rate)
                                    + v_overtime_pay - v_deduction;
                ELSIF MONTHS_BETWEEN(SYSDATE, rec.hire_date) >= 24 THEN
                    v_net_salary := rec.base_salary * (1 + v_bonus_rate * 0.5)
                                    + v_overtime_pay - v_deduction;
                ELSE
                    v_net_salary := rec.base_salary + v_overtime_pay - v_deduction;
                END IF;

                -- 음수 방지
                v_net_salary := GREATEST(v_net_salary, 0);

                -- 정산 결과 INSERT
                INSERT INTO salary_settlement (
                    settle_id, emp_id, dept_id,
                    settle_year, settle_month,
                    base_salary, overtime_pay, deduction,
                    net_salary, created_at
                ) VALUES (
                    seq_settlement.NEXTVAL,
                    rec.emp_id, rec.dept_id,
                    p_year, p_month,
                    rec.base_salary, v_overtime_pay, v_deduction,
                    v_net_salary, SYSDATE
                );

                v_success_cnt  := v_success_cnt + 1;
                v_total_amount := v_total_amount + v_net_salary;

            EXCEPTION
                WHEN NO_DATA_FOUND THEN
                    -- 공제 정보 없으면 0으로 처리
                    v_deduction := 0;
                    RAISE;
            END;

        EXCEPTION
            WHEN OTHERS THEN
                v_fail_cnt := v_fail_cnt + 1;
                v_err_code := SQLCODE;
                v_err_msg  := SQLERRM;

                -- 오류 로그 기록
                INSERT INTO proc_error_log (
                    log_id, proc_name, emp_id,
                    err_code, err_msg, logged_at
                ) VALUES (
                    seq_error_log.NEXTVAL,
                    'proc_salary_settlement',
                    rec.emp_id,
                    v_err_code, v_err_msg, SYSDATE
                );
        END;
    END LOOP;

    COMMIT;

    p_result := '정산 완료: 총 ' || v_total_cnt || '명 중 성공 '
                || v_success_cnt || '명, 실패 ' || v_fail_cnt
                || '명. 총 지급액: ' || TO_CHAR(v_total_amount, 'FM999,999,999,999');

EXCEPTION
    WHEN OTHERS THEN
        ROLLBACK;
        p_result := '정산 실패: ' || SQLERRM;
        RAISE;
END proc_salary_settlement;
/


-- ============================================================
-- 2. BULK COLLECT + FORALL 성능 최적화 프로시저
-- ============================================================
CREATE OR REPLACE PROCEDURE proc_bulk_update_status (
    p_cutoff_date IN DATE,
    p_new_status  IN VARCHAR2
) AS

    TYPE t_emp_id_tab IS TABLE OF employees.emp_id%TYPE;
    v_emp_ids t_emp_id_tab;

    v_updated_cnt NUMBER := 0;

BEGIN
    -- 대상 직원 ID 일괄 수집
    SELECT emp_id
    BULK COLLECT INTO v_emp_ids
    FROM   employees
    WHERE  last_login_dt < p_cutoff_date
    AND    status        = 'ACTIVE';

    IF v_emp_ids.COUNT = 0 THEN
        RETURN;
    END IF;

    -- 대량 UPDATE
    FORALL i IN 1..v_emp_ids.COUNT
        UPDATE employees
        SET    status       = p_new_status,
               updated_at   = SYSDATE
        WHERE  emp_id = v_emp_ids(i);

    v_updated_cnt := SQL%ROWCOUNT;

    -- 감사 로그
    INSERT INTO audit_log (log_id, action, target_count, logged_at)
    VALUES (seq_audit.NEXTVAL, 'BULK_STATUS_UPDATE', v_updated_cnt, SYSDATE);

    COMMIT;

EXCEPTION
    WHEN OTHERS THEN
        ROLLBACK;
        RAISE;
END proc_bulk_update_status;
/


-- ============================================================
-- 3. MERGE INTO (UPSERT) 프로시저
-- ============================================================
CREATE OR REPLACE PROCEDURE proc_upsert_product_stock (
    p_product_id  IN NUMBER,
    p_warehouse_id IN NUMBER,
    p_quantity    IN NUMBER,
    p_unit_cost   IN NUMBER
) AS
BEGIN
    MERGE INTO product_stock t
    USING (
        SELECT p_product_id   AS product_id,
               p_warehouse_id AS warehouse_id,
               p_quantity     AS qty,
               p_unit_cost    AS cost
        FROM   DUAL
    ) s
    ON (t.product_id   = s.product_id
    AND t.warehouse_id = s.warehouse_id)
    WHEN MATCHED THEN
        UPDATE SET
            t.quantity    = t.quantity + s.qty,
            t.unit_cost   = s.cost,
            t.updated_at  = SYSDATE
    WHEN NOT MATCHED THEN
        INSERT (product_id, warehouse_id, quantity, unit_cost, created_at)
        VALUES (s.product_id, s.warehouse_id, s.qty, s.cost, SYSDATE);

    COMMIT;

EXCEPTION
    WHEN DUP_VAL_ON_INDEX THEN
        ROLLBACK;
        RAISE_APPLICATION_ERROR(-20001, '중복 재고 데이터 오류');
    WHEN OTHERS THEN
        ROLLBACK;
        RAISE;
END proc_upsert_product_stock;
/


-- ============================================================
-- 4. 함수 — 부서별 인건비 합계
-- ============================================================
CREATE OR REPLACE FUNCTION fn_get_dept_labor_cost (
    p_dept_id IN NUMBER,
    p_year    IN NUMBER,
    p_month   IN NUMBER
) RETURN NUMBER AS

    v_labor_cost NUMBER := 0;

BEGIN
    SELECT NVL(SUM(net_salary), 0)
    INTO   v_labor_cost
    FROM   salary_settlement
    WHERE  dept_id      = p_dept_id
    AND    settle_year  = p_year
    AND    settle_month = p_month;

    RETURN v_labor_cost;

EXCEPTION
    WHEN NO_DATA_FOUND THEN
        RETURN 0;
    WHEN TOO_MANY_ROWS THEN
        RAISE_APPLICATION_ERROR(-20002, '복수 행 조회 오류');
END fn_get_dept_labor_cost;
/


-- ============================================================
-- 5. Code Smell 예시 포함 프로시저 (의도적인 나쁜 패턴)
-- ============================================================
CREATE OR REPLACE PROCEDURE proc_bad_pattern_example (
    p_emp_id IN NUMBER
) AS
    v_data VARCHAR2(100);
BEGIN
    -- [S001] SELECT * 사용 — 위험 패턴
    SELECT *
    FROM   employees
    WHERE  emp_id = p_emp_id;

    -- [S002] WHEN OTHERS THEN NULL — 예외 무시
    BEGIN
        DELETE FROM temp_data WHERE emp_id = p_emp_id;
    EXCEPTION
        WHEN OTHERS THEN
            NULL;  -- 예외 완전 무시 (위험!)
    END;

    -- [S006] 동적 SQL — SQL 인젝션 주의
    EXECUTE IMMEDIATE 'UPDATE employees SET status = ''X'' WHERE emp_id = ' || p_emp_id;

    COMMIT;

EXCEPTION
    WHEN OTHERS THEN
        NULL;  -- [S002] 최상위도 예외 무시
END proc_bad_pattern_example;
/


-- ============================================================
-- 6. 패키지 — 인사 관리 유틸리티
-- ============================================================
CREATE OR REPLACE PACKAGE pkg_hr_utils AS

    -- 상수
    c_max_leave_days CONSTANT NUMBER := 15;

    -- 직원 존재 여부 확인
    FUNCTION fn_emp_exists (p_emp_id IN NUMBER) RETURN BOOLEAN;

    -- 연차 잔여일 계산
    FUNCTION fn_calc_remaining_leave (
        p_emp_id    IN NUMBER,
        p_year      IN NUMBER
    ) RETURN NUMBER;

    -- 부서 이동 처리
    PROCEDURE proc_transfer_dept (
        p_emp_id      IN NUMBER,
        p_new_dept_id IN NUMBER,
        p_reason      IN VARCHAR2
    );

END pkg_hr_utils;
/

CREATE OR REPLACE PACKAGE BODY pkg_hr_utils AS

    FUNCTION fn_emp_exists (p_emp_id IN NUMBER) RETURN BOOLEAN AS
        v_cnt NUMBER;
    BEGIN
        SELECT COUNT(*)
        INTO   v_cnt
        FROM   employees
        WHERE  emp_id = p_emp_id;
        RETURN v_cnt > 0;
    EXCEPTION
        WHEN OTHERS THEN
            RETURN FALSE;
    END fn_emp_exists;

    FUNCTION fn_calc_remaining_leave (
        p_emp_id IN NUMBER,
        p_year   IN NUMBER
    ) RETURN NUMBER AS
        v_used   NUMBER := 0;
        v_remain NUMBER;
    BEGIN
        SELECT NVL(SUM(leave_days), 0)
        INTO   v_used
        FROM   leave_history
        WHERE  emp_id      = p_emp_id
        AND    leave_year  = p_year;

        v_remain := c_max_leave_days - v_used;
        RETURN GREATEST(v_remain, 0);

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            RETURN c_max_leave_days;
    END fn_calc_remaining_leave;

    PROCEDURE proc_transfer_dept (
        p_emp_id      IN NUMBER,
        p_new_dept_id IN NUMBER,
        p_reason      IN VARCHAR2
    ) AS
        v_old_dept_id NUMBER;
    BEGIN
        -- 현재 부서 조회
        SELECT dept_id
        INTO   v_old_dept_id
        FROM   employees
        WHERE  emp_id = p_emp_id;

        -- 부서 변경
        UPDATE employees
        SET    dept_id      = p_new_dept_id,
               updated_at   = SYSDATE
        WHERE  emp_id = p_emp_id;

        -- 이력 기록
        INSERT INTO dept_transfer_history (
            transfer_id, emp_id,
            old_dept_id, new_dept_id,
            reason, transferred_at
        ) VALUES (
            seq_transfer.NEXTVAL, p_emp_id,
            v_old_dept_id, p_new_dept_id,
            p_reason, SYSDATE
        );

        COMMIT;

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            RAISE_APPLICATION_ERROR(-20003, '직원 정보를 찾을 수 없습니다: ' || p_emp_id);
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END proc_transfer_dept;

END pkg_hr_utils;
/


-- ============================================================
-- 7. 트리거 — 급여 변경 감사
-- ============================================================
CREATE OR REPLACE TRIGGER trg_salary_audit
    BEFORE UPDATE OF base_salary ON employees
    FOR EACH ROW
DECLARE
    v_change_pct NUMBER;
BEGIN
    -- 변경률 계산
    IF :OLD.base_salary > 0 THEN
        v_change_pct := ROUND(
            (:NEW.base_salary - :OLD.base_salary) / :OLD.base_salary * 100, 2
        );
    ELSE
        v_change_pct := 0;
    END IF;

    -- 비정상적 인상 경고 (50% 초과)
    IF v_change_pct > 50 THEN
        INSERT INTO salary_alert (
            alert_id, emp_id,
            old_salary, new_salary,
            change_pct, alerted_at
        ) VALUES (
            seq_alert.NEXTVAL, :NEW.emp_id,
            :OLD.base_salary, :NEW.base_salary,
            v_change_pct, SYSDATE
        );
    END IF;

    -- 감사 로그
    INSERT INTO salary_audit_log (
        log_id, emp_id,
        old_salary, new_salary,
        change_pct, changed_by, changed_at
    ) VALUES (
        seq_salary_log.NEXTVAL, :NEW.emp_id,
        :OLD.base_salary, :NEW.base_salary,
        v_change_pct, USER, SYSDATE
    );

EXCEPTION
    WHEN OTHERS THEN
        RAISE_APPLICATION_ERROR(-20099, '급여 감사 로그 오류: ' || SQLERRM);
END trg_salary_audit;
/
