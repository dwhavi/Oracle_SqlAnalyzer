import React from 'react';
import { Badge, Card, DataTable } from '../shared/index.jsx';
import { Box, Variable, ArrowRightLeft, AlertCircle, Activity } from 'lucide-react';

function typeIcon(type) {
  const icons = {
    Procedure: '⚙️',
    Function: '𝑓',
    Trigger: '⚡',
    Package: '📦',
    PackageBody: '📦',
    TypeDef: '🔷',
  };
  return icons[type] || '📄';
}

function ccLabel(cc) {
  if (cc <= 5) return { text: '낮음', variant: 'success' };
  if (cc <= 10) return { text: '보통', variant: 'warning' };
  return { text: '높음', variant: 'danger' };
}

export function StructureTab({ result, onLineClick }) {
  if (!result || !result.objects || result.objects.length === 0) {
    return <div className="empty-state">분석 결과가 없습니다. 코드를 입력하고 분석을 실행하세요.</div>;
  }

  return (
    <div className="tab-content structure-tab">
      {/* 요약 카드들 */}
      <div className="summary-grid">
        <SummaryCard icon="⚙️" label="프로시저" value={result.summary.procedureCount || 0} />
        <SummaryCard icon="𝑓" label="함수" value={result.summary.functionCount || 0} />
        <SummaryCard icon="⚡" label="트리거" value={result.summary.triggerCount || 0} />
        <SummaryCard icon="📦" label="패키지" value={result.summary.packageCount || 0} />
        <SummaryCard icon="📋" label="DML 작업" value={result.summary.totalDmlOps || 0} />
        <SummaryCard icon="📏" label="전체 라인" value={result.totalLines || 0} />
      </div>

      {result.objects.map((obj, idx) => (
        <ObjectCard key={idx} obj={obj} onLineClick={onLineClick} />
      ))}
    </div>
  );
}

function SummaryCard({ icon, label, value }) {
  return (
    <div className="summary-card">
      <span className="summary-card__icon">{icon}</span>
      <div className="summary-card__body">
        <span className="summary-card__value">{value}</span>
        <span className="summary-card__label">{label}</span>
      </div>
    </div>
  );
}

function ObjectCard({ obj, onLineClick }) {
  const cc = obj.cyclomaticComplexity || 1;
  const ccInfo = ccLabel(cc);

  return (
    <div className="object-card">
      <div className="object-card__header">
        <div className="object-card__title">
          <span className="object-type-icon">{typeIcon(obj.type)}</span>
          <span className="object-name">{obj.name}</span>
          <Badge variant="type">{obj.type}</Badge>
        </div>
        <div className="object-card__meta">
          <span
            className="meta-item line-link"
            onClick={() => obj.line && onLineClick?.(obj.line)}
            title="에디터에서 보기"
            style={{ cursor: 'pointer', textDecoration: 'underline' }}
          >
            라인 {obj.line}
          </span>
          <div className="cc-badge" title="Cyclomatic Complexity">
            <Activity size={12} />
            <span>복잡도 {cc}</span>
            <Badge variant={ccInfo.variant}>{ccInfo.text}</Badge>
          </div>
        </div>
      </div>

      {/* 반환 타입 (함수만) */}
      {obj.returnType && (
        <div className="object-card__section">
          <div className="section-label"><ArrowRightLeft size={13} /> 반환 타입</div>
          <code className="return-type">{obj.returnType}</code>
        </div>
      )}

      {/* 파라미터 */}
      {obj.params && obj.params.length > 0 && (
        <div className="object-card__section">
          <div className="section-label"><Box size={13} /> 파라미터 ({obj.params.length})</div>
          <DataTable
            columns={[
              { key: 'name', label: '이름' },
              { key: 'direction', label: '방향' },
              { key: 'type', label: '타입' },
            ]}
            rows={obj.params}
            emptyText="파라미터 없음"
          />
        </div>
      )}

      {/* 변수 */}
      {obj.variables && obj.variables.length > 0 && (
        <div className="object-card__section">
          <div className="section-label"><Variable size={13} /> 변수 선언 ({obj.variables.length})</div>
          <DataTable
            columns={[
              { key: 'name', label: '이름' },
              { key: 'type', label: '구분' },
              { key: 'dataType', label: '데이터 타입' },
              { key: 'isConstantLabel', label: '상수' },
              { key: 'defaultValue', label: '기본값' },
            ]}
            rows={obj.variables.map(v => ({
              ...v,
              isConstantLabel: v.isConstant ? '✅' : '',
            }))}
            emptyText="변수 없음"
          />
        </div>
      )}

      {/* 예외 처리 */}
      {obj.exceptions && obj.exceptions.length > 0 && (
        <div className="object-card__section">
          <div className="section-label"><AlertCircle size={13} /> 예외 처리</div>
          <div className="exception-list">
            {obj.exceptions.map((ex, i) => (
              <Badge key={i} variant="exception">{ex}</Badge>
            ))}
          </div>
        </div>
      )}

      {/* 패키지 서브프로그램 */}
      {obj.subPrograms && obj.subPrograms.length > 0 && (
        <div className="object-card__section">
          <div className="section-label">📦 서브프로그램 ({obj.subPrograms.length})</div>
          {obj.subPrograms.map((sub, i) => (
            <ObjectCard key={i} obj={sub} />
          ))}
        </div>
      )}
    </div>
  );
}
