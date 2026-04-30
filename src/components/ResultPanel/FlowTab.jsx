import React, { useState } from 'react';

const kindStyles = {
  IF: { color: '#60a5fa', icon: '◆' },
  THEN: { color: '#93c5fd', icon: '▸' },
  ELSIF: { color: '#60a5fa', icon: '◇' },
  ELSE: { color: '#818cf8', icon: '◇' },
  LOOP: { color: '#34d399', icon: '↻' },
  CASE: { color: '#c084fc', icon: '⬡' },
  EXCEPTION: { color: '#f87171', icon: '⚠' },
  WHEN: { color: '#fbbf24', icon: '→' },
  DML: { color: '#a78bfa', icon: '⊞' },
  EXECUTE: { color: '#d946ef', icon: '⚙' },
  PIPE: { color: '#06b6d4', icon: '⑄' },
  CALL: { color: '#67e8f9', icon: '→' },
  RETURN: { color: '#86efac', icon: '⏎' },
  TRANSACTION: { color: '#fcd34d', icon: '💾' },
  RAISE: { color: '#fb923c', icon: '↑' },
  BEGIN: { color: '#6ee7b7', icon: '▶' },
  DECLARE: { color: '#a5b4fc', icon: '📋' },
  EXIT: { color: '#fdba74', icon: '⏏' },
};

function FlowNode({ node, depth = 0, onLineClick }) {
  const [expanded, setExpanded] = useState(true);
  const style = kindStyles[node.kind] || { color: '#94a3b8', icon: '•' };
  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className="flow-node" style={{ paddingLeft: `${depth * 20}px` }}>
      <div
        className={`flow-node__row ${hasChildren ? 'flow-node__row--expandable' : ''}`}
        onClick={() => hasChildren && setExpanded(e => !e)}
      >
        <span className="flow-node__connector">
          {depth > 0 && <span className="flow-node__line" />}
        </span>
        <span className="flow-node__icon" style={{ color: style.color }}>{style.icon}</span>
        <span className="flow-node__label" style={{ color: style.color }}>{node.label}</span>
        {node.line && (
          <span
            className="flow-node__line-num"
            title="에디터에서 보기"
            onClick={(e) => { e.stopPropagation(); onLineClick?.(node.line); }}
            style={{ cursor: 'pointer', textDecoration: 'underline' }}
          >
            L{node.line}
          </span>
        )}
        {hasChildren && (
          <span className="flow-node__toggle">{expanded ? '▾' : '▸'}</span>
        )}
      </div>
      {hasChildren && expanded && (
        <div className="flow-node__children">
          {node.children.map((child, i) => (
            <FlowNode key={i} node={child} depth={depth + 1} onLineClick={onLineClick} />
          ))}
        </div>
      )}
    </div>
  );
}

export function FlowTab({ result, onLineClick }) {
  if (!result || !result.objects || result.objects.length === 0) {
    return <div className="empty-state">분석 결과가 없습니다.</div>;
  }

  return (
    <div className="tab-content flow-tab">
      {result.objects.map((obj, i) => (
        <div key={i} className="flow-object">
          <div className="flow-object__header">
            <span className="flow-object__name">{obj.name}</span>
            <span className="flow-object__type">{obj.type}</span>
          </div>
          {obj.flowTree && obj.flowTree.length > 0 ? (
            <div className="flow-tree">
              <FlowNode node={{ label: 'BEGIN', kind: 'BEGIN', children: obj.flowTree }} depth={0} />
            </div>
          ) : (
            <div className="empty-state">흐름 정보가 없습니다.</div>
          )}
        </div>
      ))}
    </div>
  );
}
