/** Placeholder for the summary panel and first two charts while a request runs. */
export function ResultsSkeleton() {
  return (
    <div className="results" aria-hidden="true">
      <div className="panel skeleton skeleton--summary" />
      <div className="chart-grid">
        <div className="panel skeleton skeleton--chart" />
        <div className="panel skeleton skeleton--chart" />
      </div>
    </div>
  )
}
