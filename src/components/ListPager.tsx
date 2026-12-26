export const LIST_PAGE_SIZE = 10

export function pageRows<T>(rows: T[], page: number) {
  const start = page * LIST_PAGE_SIZE
  return rows.slice(start, start + LIST_PAGE_SIZE)
}

export function ListPager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE))
  if (total === 0) return null
  return (
    <div className="sales-pager">
      <button type="button" className="btn btn-secondary" disabled={page === 0} onClick={() => onPage(Math.max(0, page - 1))}>
        Rudi
      </button>
      <span>Ukurasa {page + 1} kati ya {pageCount} · mistari {total}</span>
      <button type="button" className="btn btn-secondary" disabled={page + 1 >= pageCount} onClick={() => onPage(page + 1)}>
        Ifuatayo
      </button>
    </div>
  )
}
