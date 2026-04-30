import React from 'react';
import { Badge } from '../shared/index.jsx';
import { ShieldAlert, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';

const severityConfig = {
  DANGER: { icon: ShieldAlert, color: '#ef4444', label: '위험', variant: 'danger' },
  WARNING: { icon: AlertTriangle, color: '#f59e0b', label: '경고', variant: 'warning' },
  INFO: { icon: Info, color: '#3b82f6', label: '권장', variant: 'info' },
};

export function ReportTab({ result, onLineClick }) {
  if (!result || !result.objects || result.objects.length === 0) {
    return <div className="empty-state">분석 결과가 없습니다.</div>;
  }

  const allPatterns = result.objects.flatMap(o => (o.patterns || []).map(p => ({ ...p, object: o.name })));
  const allSmells = result.objects.flatMap(o => (o.smells || []).map(s => ({ ...s, object: o.name })));

  const dangerCount = allSmells.filter(s => s.severity === 'DANGER').length;
  const warnCount = allSmells.filter(s => s.severity === 'WARNING').length;
  const infoCount = allSmells.filter(s => s.severity === 'INFO').length;

  return (
    <div className="tab-content report-tab" id="report-export-area">
      {/* 요약 헤더 */}
      <div className="report-header">
        <h2 className="report-title">📄 PL/SQL 분석 리포트</h2>
        <div className="report-meta">
          <span>총 오브젝트: <strong>{result.objects.length}</strong></span>
          <span>감지 패턴: <strong>{allPatterns.length}</strong></span>
          <span>Code Smell: <strong>{allSmells.length}</strong></span>
        </div>
      </div>

      {/* Code Smell 요약 게이지 */}
      {allSmells.length > 0 && (
        <div className="smell-summary">
          <div className="smell-gauge">
            {dangerCount > 0 && <SmellBadge icon={ShieldAlert} count={dangerCount} label="위험" color="#ef4444" />}
            {warnCount > 0 && <SmellBadge icon={AlertTriangle} count={warnCount} label="경고" color="#f59e0b" />}
            {infoCount > 0 && <SmellBadge icon={Info} count={infoCount} label="권장" color="#3b82f6" />}
          </div>
        </div>
      )}

      {/* 패턴 섹션 */}
      {allPatterns.length > 0 && (
        <section className="report-section">
          <h3 className="report-section__title">✨ 감지된 패턴</h3>
          <div className="pattern-list">
            {allPatterns.map((p, i) => (
              <div key={i} className="pattern-card">
                <div className="pattern-card__header">
                  <Badge variant="pattern">{p.id}</Badge>
                  <span className="pattern-card__label">{p.label}</span>
                  <span className="pattern-card__object">({p.object})</span>
                  {p.line && (
                    <span 
                      className="pattern-card__line" 
                      onClick={() => onLineClick?.(p.line)}
                      title="에디터에서 보기"
                      style={{ marginLeft: 'auto', fontSize: '11px', color: '#60a5fa', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      L{p.line}
                    </span>
                  )}
                </div>
                <p className="pattern-card__desc">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Code Smell 섹션 */}
      {allSmells.length > 0 && (
        <section className="report-section">
          <h3 className="report-section__title">🔍 Code Smell 탐지 결과</h3>
          <div className="smell-list">
            {allSmells.map((s, i) => {
              const cfg = severityConfig[s.severity] || severityConfig.INFO;
              const Icon = cfg.icon;
              return (
                <div key={i} className={`smell-card smell-card--${cfg.variant}`}>
                  <div className="smell-card__header">
                    <Icon size={16} color={cfg.color} />
                    <Badge variant={cfg.variant}>{cfg.label}</Badge>
                    <span className="smell-card__id">{s.id}</span>
                    <span className="smell-card__label">{s.label}</span>
                    <span className="smell-card__object">({s.object})</span>
                    {s.line && (
                      <span 
                        className="smell-card__line" 
                        onClick={() => onLineClick?.(s.line)}
                        title="에디터에서 보기"
                        style={{ marginLeft: 'auto', fontSize: '11px', color: '#60a5fa', cursor: 'pointer', textDecoration: 'underline' }}
                      >
                        L{s.line}
                      </span>
                    )}
                  </div>
                  <p className="smell-card__desc">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 오브젝트별 상세 */}
      <section className="report-section">
        <h3 className="report-section__title">📋 오브젝트별 상세</h3>
        {result.objects.map((obj, i) => (
          <div key={i} className="report-object">
            <div className="report-object__title">
              <span>{obj.name}</span>
              <Badge variant="type">{obj.type}</Badge>
              <span className="report-object__cc">복잡도: {obj.cyclomaticComplexity}</span>
            </div>
            {obj.dmlOps && obj.dmlOps.length > 0 && (
              <div className="report-object__dml">
                <strong>DML 작업:</strong>
                {obj.dmlOps.map((d, j) => (
                  <span key={j} className="dml-tag">
                    {d.operation} → {d.tables.join(', ')}
                  </span>
                ))}
              </div>
            )}
            {obj.calls && obj.calls.length > 0 && (
              <div className="report-object__calls">
                <strong>호출 관계:</strong>
                {obj.calls.map((c, j) => (
                  <span key={j} className="call-tag">{c.name}()</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      {allPatterns.length === 0 && allSmells.length === 0 && (
        <div className="empty-state">
          <CheckCircle2 size={32} color="#22c55e" />
          <p>특이 패턴이나 Code Smell이 감지되지 않았습니다.</p>
        </div>
      )}
    </div>
  );
}

function SmellBadge({ icon: Icon, count, label, color }) {
  return (
    <div className="smell-badge" style={{ borderColor: color }}>
      <Icon size={18} color={color} />
      <span style={{ color }}>{count}</span>
      <span className="smell-badge__label">{label}</span>
    </div>
  );
}
