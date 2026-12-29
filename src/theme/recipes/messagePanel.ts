import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'

const rule = { borderColor: 'border.rule' } satisfies SystemStyleObject

const bubble = {
  flexShrink: '0',
  alignSelf: 'flex-start',
  maxW: '[calc({sizes.72} - {sizes.2})]',
  px: '3.5',
  py: '2.5',
  borderRadius: 'note',
  bg: 'bg.muted',
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
  textWrap: 'pretty',
} satisfies SystemStyleObject

const foot = { display: 'flex', gap: '2', borderTopWidth: 'hairline', ...rule } satisfies SystemStyleObject

// A panel where one writes a message and reads the answer (the help panel): head, conversation and foot.
export const MessagePanel = defineSlotRecipe({
  slots: [
    'root',
    'head',
    'heading',
    'title',
    'subtitle',
    'body',
    'bubble',
    'own',
    'offer',
    'offerLabel',
    'actions',
    'failure',
    'compose',
    'done',
    'status',
  ],
  base: {
    root: {
      display: 'flex',
      flexDirection: 'column',
      flex: '1',
      minH: '0',
      maxH: '[85dvh]',
      fontSize: 'control',
      lineHeight: 'moderate',
      textAlign: 'start',
      color: 'fg',
    },
    head: {
      display: 'flex',
      alignItems: 'flex-start',
      gap: '2',
      pt: '3',
      pe: '2.5',
      pb: 'row',
      ps: '4',
      borderBottomWidth: 'hairline',
      ...rule,
    },
    heading: { display: 'flex', flexDirection: 'column', flex: '1', minW: '0' },
    title: { fontSize: 'item', fontWeight: 'semibold', lineHeight: '[1.35]' },
    subtitle: { fontSize: 'xs-plus', lineHeight: '[1.35]', color: 'fg.subtle' },
    body: {
      display: 'flex',
      flexDirection: 'column',
      gap: '3.5',
      flex: '1',
      minH: '0',
      overflowY: 'auto',
      p: '4',
    },
    bubble,
    own: { ...bubble, alignSelf: 'flex-end', bg: 'accent.subtle' },
    offer: { display: 'flex', flexDirection: 'column', flexShrink: '0', gap: '2' },
    offerLabel: { fontSize: 'sm', color: 'fg.muted' },
    actions: { display: 'flex', flexWrap: 'wrap', gap: '2' },
    failure: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', flexShrink: '0', gap: '2' },
    compose: { ...foot, alignItems: 'flex-end', p: '3' },
    done: { ...foot, alignItems: 'center', justifyContent: 'space-between', py: '3', pe: '3', ps: '4' },
    status: { fontSize: 'sm', color: 'fg.subtle' },
  },
})
