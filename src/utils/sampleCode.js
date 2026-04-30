/**
 * 내장 샘플 PL/SQL 코드
 * 다양한 패턴을 포함한 실제적인 예제
 */

export const SAMPLE_CODE = `
CREATE OR REPLACE PROCEDURE process_employee_bonus (
  p_dept_id    IN  NUMBER,
  p_bonus_rate IN  NUMBER DEFAULT 0.1,
  p_result     OUT VARCHAR2
) AS
  -- 지역 변수 선언
  v_emp_count  NUMBER := 0;
  v_total_bonus NUMBER := 0;
  v_dept_name  VARCHAR2(100);
  c_max_bonus  CONSTANT NUMBER := 50000;

  -- 커서 정의
  CURSOR cur_employees IS
    SELECT emp_id, salary, emp_name
    FROM   employees
    WHERE  dept_id = p_dept_id
    AND    status  = 'ACTIVE';

BEGIN
  -- 부서명 조회
  SELECT dept_name
  INTO   v_dept_name
  FROM   departments
  WHERE  dept_id = p_dept_id;

  -- 직원별 보너스 처리
  FOR rec IN cur_employees LOOP
    DECLARE
      v_bonus NUMBER;
    BEGIN
      v_bonus := rec.salary * p_bonus_rate;

      -- 최대 보너스 한도 적용
      IF v_bonus > c_max_bonus THEN
        v_bonus := c_max_bonus;
      ELSIF v_bonus < 0 THEN
        v_bonus := 0;
      END IF;

      -- 보너스 내역 INSERT
      INSERT INTO bonus_history (
        emp_id, bonus_amount, process_date, dept_id
      ) VALUES (
        rec.emp_id, v_bonus, SYSDATE, p_dept_id
      );

      -- 급여 테이블 UPDATE
      UPDATE employees
      SET    last_bonus     = v_bonus,
             last_bonus_dt  = SYSDATE
      WHERE  emp_id = rec.emp_id;

      v_emp_count  := v_emp_count + 1;
      v_total_bonus := v_total_bonus + v_bonus;
    EXCEPTION
      WHEN OTHERS THEN
        RAISE_APPLICATION_ERROR(-20001, '보너스 처리 오류: ' || SQLERRM);
    END;
  END LOOP;

  COMMIT;

  p_result := v_dept_name || ' 부서 ' || v_emp_count ||
              '명 처리 완료. 총 보너스: ' || TO_CHAR(v_total_bonus, 'FM999,999,999');

EXCEPTION
  WHEN NO_DATA_FOUND THEN
    p_result := '해당 부서를 찾을 수 없습니다. (dept_id=' || p_dept_id || ')';
    ROLLBACK;
  WHEN OTHERS THEN
    p_result := '처리 실패: ' || SQLERRM;
    ROLLBACK;
    RAISE;
END process_employee_bonus;
/

CREATE OR REPLACE FUNCTION get_dept_salary_sum (
  p_dept_id IN NUMBER
) RETURN NUMBER AS
  v_total NUMBER := 0;
BEGIN
  SELECT SUM(salary)
  INTO   v_total
  FROM   employees
  WHERE  dept_id = p_dept_id
  AND    status  = 'ACTIVE';

  RETURN NVL(v_total, 0);

EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RETURN 0;
END get_dept_salary_sum;
/

CREATE OR REPLACE TRIGGER trg_emp_audit
  BEFORE INSERT OR UPDATE ON employees
  FOR EACH ROW
DECLARE
  v_action VARCHAR2(10);
BEGIN
  IF INSERTING THEN
    v_action := 'INSERT';
  ELSE
    v_action := 'UPDATE';
  END IF;

  INSERT INTO emp_audit_log (
    emp_id, action, changed_at, changed_by
  ) VALUES (
    :NEW.emp_id, v_action, SYSDATE, USER
  );
END trg_emp_audit;
/
`.trim();

export const SAMPLE_MERGE = `
CREATE OR REPLACE PROCEDURE upsert_product_price (
  p_product_id  IN NUMBER,
  p_new_price   IN NUMBER
) AS
BEGIN
  MERGE INTO product_prices t
  USING (SELECT p_product_id AS pid, p_new_price AS price FROM DUAL) s
  ON (t.product_id = s.pid)
  WHEN MATCHED THEN
    UPDATE SET t.price = s.price, t.updated_at = SYSDATE
  WHEN NOT MATCHED THEN
    INSERT (product_id, price, created_at) VALUES (s.pid, s.price, SYSDATE);

  COMMIT;
END upsert_product_price;
/
`.trim();
