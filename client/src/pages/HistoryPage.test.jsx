import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { HistoryPage } from './HistoryPage.jsx'

// The list loads in an effect, which server rendering never runs; fail loudly if that changes.
vi.mock('../lib/api.js', () => ({
  apiFetch: () => { throw new Error('HistoryPage fetched during render') },
  errorMessage: () => '',
}))

const render = () => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/history']}>
    <HistoryPage />
  </MemoryRouter>,
)

describe('HistoryPage before the list loads', () => {
  const html = render()

  it('shows the heading and a way to start a new chat', () => {
    expect(html).toContain('<h2 class="page__title">Conversations</h2>')
    expect(html).toContain('<p class="page__lede">Pick up where you left off.</p>')
    expect(html).toMatch(/<button type="button" class="btn btn--secondary">.*New chat<\/button>/)
  })

  it('has an empty, labelled search field', () => {
    expect(html).toContain('<label for="history-search" class="sr-only">Search conversations</label>')
    expect(html).toContain(
      '<input id="history-search" type="search" class="input search-field__input" placeholder="Search conversations" value=""/>',
    )
  })

  it('shows four hidden skeleton rows while loading', () => {
    expect(html).toContain('<ul class="history-list" aria-hidden="true">')
    expect(html.match(/<li class="skeleton skeleton--row"><\/li>/g)).toHaveLength(4)
  })

  it('shows no empty state, groups, or error until the list arrives', () => {
    expect(html).not.toContain('empty-state')
    expect(html).not.toContain('No conversations yet')
    expect(html).not.toContain('history-group')
    expect(html).not.toContain('role="alert"')
  })
})
