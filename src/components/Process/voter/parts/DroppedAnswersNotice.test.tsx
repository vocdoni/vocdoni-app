import { screen } from '@testing-library/react'
import { reactComponentsNamespace } from '@vocdoni/react-components'
import { createTestI18n } from '~src/test-utils'
import { renderWithFlow, testFlow } from '../test-flow'
import { DroppedAnswersNotice } from './DroppedAnswersNotice'

describe('DroppedAnswersNotice', () => {
  it('names each answer the cast left out by its question number, in the SDK sentence of its reason', async () => {
    const i18nInstance = await createTestI18n({
      resources: {
        en: {
          [reactComponentsNamespace]: {
            errors: {
              vote_dropped_question: 'Answer {{number}} closed',
              vote_dropped_question_not_votable: 'Answer {{number}} not now',
            },
          },
        },
      },
      useReactI18next: true,
    })
    renderWithFlow(
      <DroppedAnswersNotice />,
      testFlow({
        dropped: [
          { index: 0, reason: 'closed' },
          { index: 2, reason: 'paused' },
        ],
      }),
      { i18nInstance }
    )
    expect(screen.getByRole('status')).toHaveTextContent('Answer 1 closed')
    expect(screen.getByText('Answer 3 not now')).toBeInTheDocument()
  })

  it('renders nothing when the cast left no answer out', () => {
    renderWithFlow(<DroppedAnswersNotice />, testFlow({ dropped: [] }))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
