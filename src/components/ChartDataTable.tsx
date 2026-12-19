// The numbers behind a chart, as a table only screen readers see (WCAG
// 1.1.1 / 1.4.1). The drawn chart next to it is aria-hidden, so a screen
// reader reads these rows instead of a picture it cannot describe. The
// first column of each row is that row's header (a date, a cycle).

export default function ChartDataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}) {
  // sr-only goes on a wrapping div, not on the table: a table never
  // shrinks below its content's width, so an sr-only table still pushed
  // the page 17 px sideways on a 320 px phone (Records, a trend open).
  return (
    <div className="sr-only">
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map(c => <th key={c} scope="col">{c}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((v, j) => (j === 0
              ? <th key={j} scope="row">{v}</th>
              : <td key={j}>{v}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
