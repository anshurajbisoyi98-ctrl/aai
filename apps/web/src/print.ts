/**
 * Print one region of the page. Slips print on 80 mm thermal paper, forms on A4; the
 * body class selects which region is visible to the printer (see index.css).
 */
export function printRegion(kind: 'slip' | 'form') {
  document.body.dataset.print = kind;
  const done = () => {
    delete document.body.dataset.print;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}
