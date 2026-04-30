/**
 * PDF 내보내기 유틸리티
 * 
 * 기존 html2canvas 방식은 텍스트가 깨지거나 페이지 경계에서 잘리는 문제가 있어,
 * 브라우저의 기본 인쇄 기능(Print to PDF)을 활용하여 고품질의 벡터 PDF를 생성하도록 변경했습니다.
 */

export function exportToPdf(elementId, filename = 'plsql-analysis-report.pdf') {
  // 사용자가 인쇄 대화상자에서 'PDF로 저장'을 선택하도록 유도합니다.
  // CSS의 @media print 미디어 쿼리가 화면 요소를 제어하여 리포트만 깔끔하게 출력되도록 합니다.
  window.print();
}
