/**
 * Analyzer — 의미 분석기
 * AST → 분석 결과(패턴 매칭, Code Smell, Cyclomatic Complexity)
 *
 * v2: CC를 AST flow 기반으로 재계산 (rawText 의존 제거)
 *     패턴/스멜도 AST 구조 기반으로 전환
 */

import { detectPatterns } from './rules/patterns.js';
import { detectSmells } from './rules/smells.js';

/**
 * @param {Object} ast - parser.parse() 결과
 * @param {string} rawText - 원본 소스 코드
 * @returns {Object} 분석 결과
 */
export function analyze(ast, rawText) {
  const lines = rawText.split('\n');
  const results = {
    objects: [],
    totalLines: lines.length,
    summary: {},
  };

  for (const obj of ast.objects) {
    const analyzed = analyzeObject(obj, rawText, lines);
    results.objects.push(analyzed);
  }

  results.summary = {
    procedureCount: results.objects.filter(o => o.type === 'Procedure').length,
    functionCount: results.objects.filter(o => o.type === 'Function').length,
    triggerCount: results.objects.filter(o => o.type === 'Trigger').length,
    packageCount: results.objects.filter(o => ['Package', 'PackageBody'].includes(o.type)).length,
    totalDmlOps: results.objects.reduce((s, o) => s + (o.dmlOps || []).length, 0),
    totalPatterns: results.objects.reduce((s, o) => s + (o.patterns || []).length, 0),
    totalSmells: results.objects.reduce((s, o) => s + (o.smells || []).length, 0),
  };

  return results;
}

function analyzeObject(obj, rawText, lines) {
  // CC를 AST flow 기반으로 계산 (rawText regex 아님!)
  const cc = calcCyclomaticComplexity(obj);
  const patterns = detectPatterns(obj, rawText);
  const smells = detectSmells(obj, rawText);

  // 의존성 맵: 테이블 접근 매트릭스
  const tableMatrix = buildTableMatrix(obj);

  // 패키지의 경우 서브프로그램도 분석
  let subAnalyzed = [];
  if (obj.subPrograms && obj.subPrograms.length > 0) {
    subAnalyzed = obj.subPrograms.map(sub => analyzeObject(sub, rawText, lines));
  }

  return {
    ...obj,
    patterns,
    smells,
    cyclomaticComplexity: cc,
    tableMatrix,
    subPrograms: subAnalyzed,
  };
}

/**
 * Cyclomatic Complexity = 1 + (분기점 수)
 * AST flow 트리를 재귀적으로 순회하여 계산
 */
function calcCyclomaticComplexity(obj) {
  let cc = 1;
  cc += countDecisionPoints(obj.flow || []);
  return cc;
}

function countDecisionPoints(flowNodes) {
  let count = 0;
  for (const node of flowNodes) {
    switch (node.type) {
      case 'If':
        count += 1; // IF 자체
        // ELSIF 각각 +1
        if (node.branches) {
          for (const branch of node.branches) {
            if (branch.type === 'ElsIf') count += 1;
          }
        }
        // IF body 내부 재귀
        count += countDecisionPoints(node.body || []);
        // 각 branch body 내부 재귀
        if (node.branches) {
          for (const branch of node.branches) {
            count += countDecisionPoints(branch.body || []);
          }
        }
        break;

      case 'Loop':
        count += 1; // LOOP/FOR/WHILE 각각 +1
        count += countDecisionPoints(node.body || []);
        break;

      case 'Case':
        // 각 WHEN 절 +1
        if (node.whenClauses) {
          count += node.whenClauses.length;
          for (const clause of node.whenClauses) {
            count += countDecisionPoints(clause.body || []);
          }
        }
        count += countDecisionPoints(node.elseBody || []);
        break;

      case 'ExceptionBlock':
        if (node.handlers) {
          count += node.handlers.length; // 각 WHEN +1
          for (const handler of node.handlers) {
            count += countDecisionPoints(handler.body || []);
          }
        }
        break;

      case 'BeginBlock':
      case 'DeclareBlock':
        count += countDecisionPoints(node.body || []);
        break;

      case 'Exit':
        if (node.condition) count += 1; // EXIT WHEN = 분기점
        break;
    }
  }
  return count;
}

/**
 * 테이블 접근 매트릭스 생성
 * [{table, select, insert, update, delete, merge}]
 */
function buildTableMatrix(obj) {
  const map = new Map();

  const dmlOps = [...(obj.dmlOps || [])];
  // 서브프로그램 포함
  for (const sub of (obj.subPrograms || [])) {
    dmlOps.push(...(sub.dmlOps || []));
  }

  for (const { operation, tables } of dmlOps) {
    for (const table of tables) {
      if (!map.has(table)) {
        map.set(table, { table, SELECT: false, INSERT: false, UPDATE: false, DELETE: false, MERGE: false });
      }
      if (operation in map.get(table)) {
        map.get(table)[operation] = true;
      }
    }
  }

  return Array.from(map.values());
}
