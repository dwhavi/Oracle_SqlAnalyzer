/**
 * 제어 흐름 트리 생성기
 * AST flow 배열 → 트리 노드 구조 (UI 렌더링용)
 *
 * v2: 재귀적 body/branches 구조를 children으로 변환
 */

export function buildFlowTree(obj) {
  const flow = obj.flow || [];
  return buildNodes(flow);
}

function buildNodes(flowArr) {
  const nodes = [];
  for (const node of flowArr) {
    switch (node.type) {
      case 'If': {
        const ifNode = {
          label: `IF ${truncate(node.condition, 40)}`,
          kind: 'IF',
          children: [],
          line: node.line,
        };
        // IF body → children
        if (node.body && node.body.length > 0) {
          ifNode.children.push({
            label: 'THEN',
            kind: 'THEN',
            children: buildNodes(node.body),
          });
        }
        // ELSIF / ELSE branches
        if (node.branches) {
          for (const branch of node.branches) {
            if (branch.type === 'ElsIf') {
              ifNode.children.push({
                label: `ELSIF ${truncate(branch.condition, 35)}`,
                kind: 'ELSIF',
                children: buildNodes(branch.body || []),
                line: branch.line,
              });
            } else if (branch.type === 'Else') {
              ifNode.children.push({
                label: 'ELSE',
                kind: 'ELSE',
                children: buildNodes(branch.body || []),
                line: branch.line,
              });
            }
          }
        }
        nodes.push(ifNode);
        break;
      }
      case 'Loop': {
        const loopNode = {
          label: formatLoop(node),
          kind: 'LOOP',
          children: buildNodes(node.body || []),
          line: node.line,
        };
        nodes.push(loopNode);
        break;
      }
      case 'Case': {
        const caseNode = {
          label: node.expression ? `CASE ${truncate(node.expression, 30)}` : 'CASE',
          kind: 'CASE',
          children: [],
          line: node.line,
        };
        if (node.whenClauses) {
          for (const clause of node.whenClauses) {
            caseNode.children.push({
              label: `WHEN ${truncate(clause.condition, 35)}`,
              kind: 'WHEN',
              children: buildNodes(clause.body || []),
            });
          }
        }
        if (node.elseBody && node.elseBody.length > 0) {
          caseNode.children.push({
            label: 'ELSE',
            kind: 'ELSE',
            children: buildNodes(node.elseBody),
          });
        }
        nodes.push(caseNode);
        break;
      }
      case 'ExceptionBlock': {
        const excNode = {
          label: 'EXCEPTION 블록',
          kind: 'EXCEPTION',
          children: (node.handlers || []).map(h => ({
            label: `WHEN ${h.exception}`,
            kind: 'WHEN',
            children: buildNodes(h.body || []),
          })),
        };
        nodes.push(excNode);
        break;
      }
      case 'BeginBlock': {
        const beginNode = {
          label: 'BEGIN (중첩 블록)',
          kind: 'BEGIN',
          children: buildNodes(node.body || []),
        };
        nodes.push(beginNode);
        break;
      }
      case 'DeclareBlock': {
        const declNode = {
          label: `DECLARE (${(node.variables || []).length}개 변수)`,
          kind: 'DECLARE',
          children: buildNodes(node.body || []),
        };
        nodes.push(declNode);
        break;
      }
      case 'DML':
        nodes.push({
          label: `${node.operation} → ${(node.tables || []).join(', ') || '(inline)'}`,
          kind: 'DML',
          line: node.line,
        });
        break;
      case 'Call':
        nodes.push({
          label: `CALL ${node.name}()`,
          kind: 'CALL',
          line: node.line,
        });
        break;
      case 'ExecuteImmediate':
        nodes.push({
          label: `EXECUTE IMMEDIATE ${truncate(node.statement, 30)}`,
          kind: 'EXECUTE',
          line: node.line,
        });
        break;
      case 'PipeRow':
        nodes.push({
          label: `PIPE ROW ${truncate(node.row, 30)}`,
          kind: 'PIPE',
          line: node.line,
        });
        break;
      case 'Return':
        nodes.push({
          label: `RETURN ${truncate(node.value, 30)}`,
          kind: 'RETURN',
        });
        break;
      case 'Transaction':
        nodes.push({
          label: node.operation,
          kind: 'TRANSACTION',
          line: node.line,
        });
        break;
      case 'Raise':
        nodes.push({
          label: `RAISE ${node.exception || 'EXCEPTION'}`,
          kind: 'RAISE',
        });
        break;
      case 'Exit':
        nodes.push({
          label: node.condition ? `EXIT WHEN ${truncate(node.condition, 30)}` : 'EXIT',
          kind: 'EXIT',
          line: node.line,
        });
        break;
      default:
        break;
    }
  }
  return nodes;
}

function formatLoop(node) {
  if (node.subType === 'FOR') return `FOR ${node.variable} IN ${truncate(node.range, 30)}`;
  if (node.subType === 'WHILE') return `WHILE ${truncate(node.condition, 40)}`;
  return 'LOOP';
}

function truncate(str, maxLen) {
  if (!str) return '';
  return str.length > maxLen ? str.slice(0, maxLen) + '…' : str;
}
