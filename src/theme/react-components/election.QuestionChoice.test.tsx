import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '~src/test-utils'
import { ChoiceCard, electionComponents } from './election'

const QuestionChoice = electionComponents.QuestionChoice!

describe('electionComponents.QuestionChoice', () => {
  it('renders extended metadata content when presentation is extended', () => {
    render(
      <QuestionChoice
        choice={{ value: 1, title: { default: 'With skin' } } as any}
        value='1'
        label='With skin'
        selected={false}
        disabled={false}
        controlType='radio'
        presentation='extended'
        selectionMode='single'
        compact={false}
        hasImage={true}
        canOpenImageModal={true}
        dataAttrs={{ 'data-layout': 'grid' }}
        description='Detailed explanation'
        image={{ default: 'https://example.com/kiwi.jpg', thumbnail: 'https://example.com/kiwi-thumb.jpg' }}
        onSelect={() => {}}
      />
    )

    expect(screen.getByText('Detailed explanation')).toBeInTheDocument()
    expect(screen.getByAltText('With skin')).toBeInTheDocument()
  })

  it('leaves no margin under the description of a small image card on the voter page, and keeps its medium weight', () => {
    const card = (context: 'voter' | 'card', layout: 'list' | 'grid') => (
      <ChoiceCard
        context={context}
        choice={{ value: 1, title: { default: 'Pool' } } as any}
        value='1'
        label='Pool'
        selected={false}
        disabled={false}
        controlType='radio'
        presentation='extended'
        selectionMode='single'
        compact={false}
        hasImage={false}
        dataAttrs={{ 'data-layout': layout }}
        description='45.000 €'
        onSelect={() => {}}
      />
    )
    const { rerender } = render(card('voter', 'grid'))
    const voterGrid = getComputedStyle(screen.getByText('45.000 €'))
    expect(voterGrid.marginBottom).not.toBe('var(--chakra-spacing-4)')
    const voterGridWeight = voterGrid.fontWeight

    rerender(card('voter', 'list'))
    expect(getComputedStyle(screen.getByText('45.000 €')).marginBottom).toBe('var(--chakra-spacing-4)')

    rerender(card('card', 'grid'))
    const cardGrid = getComputedStyle(screen.getByText('45.000 €'))
    expect(cardGrid.marginBottom).toBe('var(--chakra-spacing-4)')
    expect(voterGridWeight).toBe(cardGrid.fontWeight)
  })

  it('renders radio for single and checkbox for multiple', () => {
    const { rerender } = render(
      <QuestionChoice
        choice={{ value: 1, title: { default: 'Choice' } } as any}
        value='1'
        label='Choice'
        selected={false}
        disabled={false}
        controlType='radio'
        presentation='basic'
        selectionMode='single'
        compact={true}
        hasImage={false}
        canOpenImageModal={false}
        dataAttrs={{ 'data-layout': 'list' }}
        onSelect={() => {}}
      />
    )

    expect(document.querySelector('input[type="radio"]')).toBeInTheDocument()
    expect(document.querySelector('[data-control-type="radio"]')).toBeInTheDocument()

    rerender(
      <QuestionChoice
        choice={{ value: 2, title: { default: 'Choice 2' } } as any}
        value='2'
        label='Choice 2'
        selected={false}
        disabled={false}
        controlType='checkbox'
        presentation='basic'
        selectionMode='multiple'
        compact={true}
        hasImage={false}
        canOpenImageModal={false}
        dataAttrs={{ 'data-layout': 'list' }}
        onSelect={() => {}}
      />
    )

    expect(document.querySelector('input[type="checkbox"]')).toBeInTheDocument()
    expect(document.querySelector('[data-control-type="checkbox"]')).toBeInTheDocument()
  })

  it('draws keyboard focus on the visible radio circle, since the native input is invisible', () => {
    render(
      <QuestionChoice
        choice={{ value: 1, title: { default: 'Choice' } } as any}
        value='1'
        label='Choice'
        selected={false}
        disabled={false}
        controlType='radio'
        presentation='basic'
        selectionMode='single'
        compact={true}
        hasImage={false}
        canOpenImageModal={false}
        dataAttrs={{ 'data-layout': 'list' }}
        onSelect={() => {}}
      />
    )

    const input = document.querySelector<HTMLInputElement>('input[type="radio"]')!
    const circle = input.nextElementSibling as HTMLElement
    const css = Array.from(document.querySelectorAll('style'))
      .map((style) => style.textContent)
      .join('\n')
    const focusRule = Array.from(circle.classList).some((name) =>
      css.includes(`.peer:is(:focus-visible, [data-focus-visible])~.${name}`)
    )

    expect(input).toHaveClass('peer')
    expect(focusRule).toBe(true)
  })

  describe('with an image', () => {
    const image = { default: 'https://example.com/kiwi.jpg', thumbnail: 'https://example.com/kiwi-thumb.jpg' }
    const option = (controlType: 'radio' | 'checkbox', props: Partial<ComponentProps<typeof QuestionChoice>> = {}) => (
      <QuestionChoice
        choice={{ value: 1, title: { default: 'With skin' } } as any}
        value='1'
        label='With skin'
        selected={false}
        disabled={false}
        controlType={controlType}
        presentation='extended'
        selectionMode={controlType === 'radio' ? 'single' : 'multiple'}
        compact={false}
        hasImage={true}
        canOpenImageModal={true}
        dataAttrs={{ 'data-layout': 'grid', 'data-choice-media': '' }}
        image={image}
        onSelect={() => {}}
        {...props}
      />
    )

    it.each(['radio', 'checkbox'] as const)('chooses the option when its image is tapped (%s)', async (controlType) => {
      const onSelect = vi.fn()
      render(option(controlType, { onSelect }))

      await userEvent.click(screen.getByAltText('With skin'))

      expect(onSelect).toHaveBeenCalledTimes(1)
      expect(onSelect).toHaveBeenCalledWith(true)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // The SDK sets `canOpenImageModal` once an image has its two sizes: neither the name nor the controls change with it.
    it.each([
      ['radio', 'With skin With skin'],
      ['checkbox', 'With skin'],
    ] as const)('has one control and the same name with one image size or two (%s)', (controlType, name) => {
      const { unmount } = render(option(controlType, { canOpenImageModal: false, image: { default: image.default } }))
      expect(screen.getByRole(controlType)).toHaveAccessibleName(name)
      unmount()

      render(option(controlType))
      expect(screen.getByRole(controlType)).toHaveAccessibleName(name)
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })

    it('shows the thumbnail, or the whole image when that is the only one', () => {
      const { unmount } = render(option('radio'))
      expect(screen.getByAltText('With skin')).toHaveAttribute('src', image.thumbnail)
      unmount()

      render(option('radio', { canOpenImageModal: false, image: { default: image.default } }))
      expect(screen.getByAltText('With skin')).toHaveAttribute('src', image.default)
    })
  })

  it('reports an unchoose for a chosen radio pressed again only when it is deselectable', () => {
    const onSelect = vi.fn()
    const props = {
      choice: { value: 1, title: { default: 'Choice' } } as any,
      value: '1',
      label: 'Choice',
      selected: true,
      disabled: false,
      controlType: 'radio' as const,
      presentation: 'basic' as const,
      selectionMode: 'single' as const,
      compact: true,
      hasImage: false,
      canOpenImageModal: false,
      dataAttrs: { 'data-layout': 'list' },
      onSelect,
    }
    const { rerender } = render(<ChoiceCard {...props} />)
    fireEvent.click(screen.getByText('Choice'))
    expect(onSelect).not.toHaveBeenCalled()

    rerender(<ChoiceCard {...props} deselectable />)
    fireEvent.click(screen.getByText('Choice'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(false)

    onSelect.mockClear()
    rerender(<ChoiceCard {...props} deselectable selected={false} />)
    fireEvent.click(screen.getByText('Choice'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(true)
  })
})
