/**
 * sample_test.sql 파일로 대규모 검증
 */
import { readFileSync } from 'fs';
import { analyzeCode } from './src/engine/index.js';

const sql = readFileSync('./sample_test.sql', 'utf-8');
console.log('=== sample_test.sql 분석 ===\n');

const result = analyzeCode(sql);

if (result.error) {
  console.error('❌ 오류:', result.error);
  process.exit(1);
}

console.log(`총 오브젝트: ${result.objects.length}`);
console.log(`총 라인: ${result.totalLines}\n`);

console.log('--- CC 결과 ---');
const ccTable = result.objects.map(o => ({
  name: o.name,
  type: o.type,
  CC: o.cyclomaticComplexity,
  패턴: (o.patterns || []).length,
  스멜: (o.smells || []).length,
  DML: (o.dmlOps || []).length,
  테이블: (o.tableMatrix || []).length,
}));
console.table(ccTable);

// CC가 모두 같은지 확인
const ccs = ccTable.map(o => o.CC);
const allSame = ccs.every(c => c === ccs[0]);
console.log(`✅ CC 값이 다양한가? ${!allSame ? 'YES' : 'NO (버그!)'}`);

// 서브프로그램이 있는 패키지 확인
const pkg = result.objects.find(o => o.type === 'PackageBody');
if (pkg && pkg.subPrograms) {
  console.log(`\n--- 패키지 ${pkg.name} 서브프로그램 ---`);
  const subTable = pkg.subPrograms.map(s => ({
    name: s.name,
    type: s.type,
    CC: s.cyclomaticComplexity,
    패턴: (s.patterns || []).length,
    스멜: (s.smells || []).length,
  }));
  console.table(subTable);
}

// Flow 트리 깊이 확인
function maxDepth(nodes, d = 0) {
  let max = d;
  for (const n of nodes) {
    if (n.flowTree) max = Math.max(max, maxDepth(n.flowTree, d + 1));
  }
  return max;
}

console.log('\n--- Flow 트리 깊이 ---');
for (const obj of result.objects) {
  const ft = obj.flowTree || [];
  const depth = treeDepth(ft);
  console.log(`  ${obj.name}: depth=${depth}`);
}

function treeDepth(nodes) {
  if (!nodes || nodes.length === 0) return 0;
  let max = 0;
  for (const n of nodes) {
    const childDepth = treeDepth(n.children || []);
    max = Math.max(max, childDepth);
  }
  return 1 + max;
}

console.log('\n=== 대규모 검증 완료 ===');
