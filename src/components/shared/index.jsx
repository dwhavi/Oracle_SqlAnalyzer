import React from 'react';

export function Badge({ children, variant = 'default' }) {
  return (
    <span className={`badge badge--${variant}`}>{children}</span>
  );
}

export function Card({ children, className = '' }) {
  return (
    <div className={`card ${className}`}>{children}</div>
  );
}

export function DataTable({ columns, rows, emptyText = '데이터 없음' }) {
  if (!rows || rows.length === 0) {
    return <div className="empty-state">{emptyText}</div>;
  }
  return (
    <div className="table-wrapper">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.key}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map(col => (
                <td key={col.key}>{row[col.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
