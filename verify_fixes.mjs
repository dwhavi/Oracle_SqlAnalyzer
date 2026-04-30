/**
 * 버그 수정 검증 스크립트
 * 샘플 코드로 분석을 실행하여 CC, flow tree, 패턴/스멜 결과를 확인
 */
import { tokenize } from './src/engine/lexer.js';
import { parse } from './src/engine/parser.js';
import { analyze } from './src/engine/analyzer.js';
import { buildFlowTree } from './src/engine/flowBuilder.js';

const SAMPLE = `
CREATE OR REPLACE PROCEDURE proc_a (p_id IN NUMBER) AS
  v_name VARCHAR2(100);
  CURSOR cur_emp IS SELECT emp_id FROM employees WHERE dept_id = p_id;
BEGIN
  SELECT dept_name INTO v_name FROM departments WHERE dept_id = p_id;

  FOR rec IN cur_emp LOOP
    IF rec.emp_id > 100 THEN
      INSERT INTO bonus_hist (emp_id, amt) VALUES (rec.emp_id, 500);
    ELSIF rec.emp_id > 50 THEN
      UPDATE employees SET status = 'B' WHERE emp_id = rec.emp_id;
    ELSE
      DELETE FROM temp_data WHERE emp_id = rec.emp_id;
    END IF;
  END LOOP;

  COMMIT;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    ROLLBACK;
  WHEN OTHERS THEN
    ROLLBACK;
    RAISE;
END proc_a;
/

CREATE OR REPLACE FUNCTION fn_simple (p_id IN NUMBER) RETURN NUMBER AS
  v_count NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_count FROM employees WHERE dept_id = p_id;
  RETURN v_count;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RETURN 0;
END fn_simple;
/
`;

console.log('=== 버그 수정 검증 시작 ===\n');

const tokens = tokenize(SAMPLE);
const ast = parse(tokens);
const result = analyze(ast, SAMPLE);

// === A1 검증: CC가 오브젝트별로 다른 값 ===
console.log('--- [A1] Cyclomatic Complexity 검증 ---');
const objs = result.objects.map(o => ({
  name: o.name,
  type: o.type,
  cc: o.cyclomaticComplexity,
}));
console.table(objs);

const ccValues = objs.map(o => o.cc);
const allSame = ccValues.every(v => v === ccValues[0]);
console.log(`CC 값들: ${ccValues.join(', ')}`);
console.log(`✅ 오브젝트별 CC가 다른가? ${!allSame ? 'YES (버그 수정됨!)' : 'NO (여전히 버그!)'}`);
console.log(`  proc_a 예상 CC: IF(1) + ELSIF(1) + LOOP(1) + WHEN*2(2) = 기본1 + 5 = 6`);
console.log(`  fn_simple 예상 CC: WHEN(1) = 기본1 + 1 = 2`);
console.log();

// === A2+A3 검증: IF/LOOP body가 트리인지 ===
console.log('--- [A2+A3] Flow 트리 구조 검증 ---');
const procA = result.objects.find(o => o.name === 'proc_a');
const flowTree = buildFlowTree(procA);

function printTree(nodes, indent = 0) {
  for (const n of nodes) {
    const prefix = '  '.repeat(indent);
    const childCount = (n.children || []).length;
    console.log(`${prefix}${n.kind}: ${n.label} ${childCount > 0 ? `[${childCount} children]` : ''}`);
    if (n.children) printTree(n.children, indent + 1);
  }
}
printTree(flowTree);

// IF 노드에 children 있는지 확인
const ifNodes = findNodes(flowTree, 'IF');
const loopNodes = findNodes(flowTree, 'LOOP');
const hasIfChildren = ifNodes.some(n => (n.children || []).length > 0);
const hasLoopChildren = loopNodes.some(n => (n.children || []).length > 0);
console.log(`\n✅ IF 노드에 children이 있는가? ${hasIfChildren ? 'YES (버그 수정됨!)' : 'NO (여전히 버그!)'}`);
console.log(`✅ LOOP 노드에 children이 있는가? ${hasLoopChildren ? 'YES (버그 수정됨!)' : 'NO (여전히 버그!)'}`);
console.log();

// === A4 검증: 패턴/스멜이 AST 기반인지 ===
console.log('--- [A4] 패턴/스멜 AST 기반 검증 ---');
for (const obj of result.objects) {
  console.log(`${obj.name} (${obj.type}):`);
  console.log(`  패턴: ${(obj.patterns || []).map(p => p.id).join(', ') || '없음'}`);
  console.log(`  스멜: ${(obj.smells || []).map(s => s.id).join(', ') || '없음'}`);
}
console.log();

// === A5 검증: JOIN 테이블 추출 ===
console.log('--- [A5] 테이블 매트릭스 ---');
for (const obj of result.objects) {
  if (obj.tableMatrix && obj.tableMatrix.length > 0) {
    console.log(`${obj.name}:`);
    console.table(obj.tableMatrix);
  }
}

console.log('\n=== 검증 완료 ===');

function findNodes(nodes, kind) {
  const found = [];
  for (const n of nodes) {
    if (n.kind === kind) found.push(n);
    if (n.children) found.push(...findNodes(n.children, kind));
  }
  return found;
}
