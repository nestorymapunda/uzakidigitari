export const LIST_PAGE_SIZE = 10

export function pageRows<T>(rows: T[], page: number, size = LIST_PAGE_SIZE) {
  const start = page * size
  return rows.slice(start, start + size)
}

export function visibleRows<T>(rows: T[], page: number, printing: boolean, size = LIST_PAGE_SIZE) {
  return printing ? rows : pageRows(rows, page, size)
}

export function ListPager({ page, total, onPage, size = LIST_PAGE_SIZE }: { page: number; total: number; onPage: (page: number) => void; size?: number }) {
  const pageCount = Math.max(1, Math.ceil(total / size))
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
