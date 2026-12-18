import { render, screen } from '~src/test-utils'
import type { ReactNode } from 'react'
import RoutedPaginatedTableFooter from './PaginatedTableFooter'

const mockUseRoutedPagination = vi.fn()

const serializeResponsiveProp = (value: unknown) => {
  if (value == null) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

vi.mock('@chakra-ui/react', async () => {
  const actual = await vi.importActual<typeof import('@chakra-ui/react')>('@chakra-ui/react')
  const React = await vi.importActual<typeof import('react')>('react')

  return {
    ...actual,
    Box: ({
      children,
      display,
      flexDirection,
      flexWrap,
      alignItems,
      justifyContent,
      ...props
    }: {
      children?: ReactNode
      display?: unknown
      flexDirection?: unknown
      flexWrap?: unknown
      alignItems?: unknown
      justifyContent?: unknown
      [key: string]: unknown
    }) =>
      React.createElement(
        'div',
        {
          'data-display': serializeResponsiveProp(display),
          'data-flex-direction': serializeResponsiveProp(flexDirection),
          'data-flex-wrap': serializeResponsiveProp(flexWrap),
          'data-align-items': serializeResponsiveProp(alignItems),
          'data-justify-content': serializeResponsiveProp(justifyContent),
          ...props,
        },
        children
      ),
    Text: ({ children, textStyle, ...props }: { children?: ReactNode; textStyle?: unknown; [key: string]: unknown }) =>
      React.createElement('span', props, children),
  }
})

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  return {
    ...actual,
    RoutedPagination: () => <div>Pagination</div>,
    Pagination: () => <div>Pagination</div>,
    usePagination: () => ({ pagination: null, initialPage: 1 }),
    useRoutedPagination: () => mockUseRoutedPagination(),
  }
})

vi.mock('./RowsPerPageSelect', () => ({
  default: () => <div>RowsPerPageSelect</div>,
}))

describe('RoutedPaginatedTableFooter', () => {
  beforeEach(() => {
    mockUseRoutedPagination.mockReturnValue({
      initialPage: 1,
      pagination: {
        currentPage: 1,
        lastPage: 3,
      },
    })
  })

  it('uses wrapping rows instead of a forced mobile column layout', () => {
    const { container } = render(<RoutedPaginatedTableFooter />)

    expect(screen.getByText('RowsPerPageSelect')).toBeInTheDocument()
    expect(screen.getByText('Pagination')).toBeInTheDocument()

    const wrappers = container.querySelectorAll('div[data-display="flex"]')
    const [root, controls] = Array.from(wrappers)

    expect(root).toHaveAttribute('data-flex-direction', 'row')
    expect(root).toHaveAttribute('data-flex-wrap', 'wrap')
    expect(controls).toHaveAttribute('data-flex-direction', 'row')
    expect(controls).toHaveAttribute('data-flex-wrap', 'wrap')
  })

  it('clamps an out-of-range page to the last available page', () => {
    mockUseRoutedPagination.mockReturnValue({
      page: 9,
      pagination: {
        currentPage: 9,
        lastPage: 3,
      },
    })

    render(<RoutedPaginatedTableFooter />)

    expect(screen.getByText('Page 3 of 3')).toBeInTheDocument()
  })

  it('renders an optional summary before the page indicator', () => {
    render(<RoutedPaginatedTableFooter summary={<span>Showing 1–10 of 25 members</span>} />)

    expect(screen.getByText('Showing 1–10 of 25 members')).toBeInTheDocument()
  })

  it('keeps the summary left and the pager right without the page size picker', () => {
    render(<RoutedPaginatedTableFooter rowsPerPage={false} summary={<span>Showing 1–10 of 25 members</span>} />)

    const summary = screen.getByText('Showing 1–10 of 25 members')
    const root = summary.parentElement
    expect(root.firstElementChild).toBe(summary)
    expect(root.lastElementChild).toContainElement(screen.getByText('Pagination'))
  })
})
