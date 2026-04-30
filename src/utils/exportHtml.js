/**
 * HTML 내보내기 유틸리티
 */

export function exportToHtml(elementId, filename = 'plsql-analysis-report.html') {
  const element = document.getElementById(elementId);
  if (!element) { alert('내보낼 요소를 찾을 수 없습니다.'); return; }

  const styles = Array.from(document.styleSheets)
    .map(sheet => {
      try {
        return Array.from(sheet.cssRules).map(rule => rule.cssText).join('\n');
      } catch {
        return '';
      }
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Oracle PL/SQL 분석 보고서</title>
  <style>
    body { background: #0f1117; color: #e2e8f0; font-family: 'Inter', sans-serif; margin: 0; padding: 20px; }
    ${styles}
  </style>
</head>
<body>
${element.outerHTML}
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
