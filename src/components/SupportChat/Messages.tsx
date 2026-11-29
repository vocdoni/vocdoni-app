import { Box, Flex } from '@chakra-ui/react'
import { keyframes } from '@emotion/react'
import { ChatMessage } from './useSupportChat'

const dotBounce = keyframes({
  '0%, 60%, 100%': { transform: 'translateY(0)', opacity: 0.4 },
  '30%': { transform: 'translateY(-4px)', opacity: 1 },
})

export const TypingIndicator = () => (
  <Flex
    aria-hidden='true'
    alignSelf='flex-start'
    align='center'
    gap='1'
    bg='bg.emphasized'
    borderRadius='xl'
    borderBottomLeftRadius='sm'
    px='3'
    py='2.5'
    animationName='[slide-from-bottom, fade-in]'
    animationDuration='fast'
    animationTimingFunction='ease-out'
    _motionReduce={{ animationName: 'fade-in' }}
  >
    {[0, 1, 2].map((dot) => (
      <Box
        key={dot}
        w='1.5'
        h='1.5'
        borderRadius='full'
        bg='fg.muted'
        css={{ animation: `${dotBounce} 1.2s ease-in-out ${dot * 0.15}s infinite` }}
        _motionReduce={{ animation: '[none]', opacity: 'inactive' }}
      />
    ))}
  </Flex>
)

export const MessageBubble = ({ message }: { message: ChatMessage }) => {
  const isUser = message.from === 'user'

  return (
    <Box
      alignSelf={isUser ? 'flex-end' : 'flex-start'}
      maxW='[85%]'
      px='3'
      py='2'
      fontSize='sm'
      lineHeight='moderate'
      whiteSpace='pre-wrap'
      wordBreak='break-word'
      borderRadius='xl'
      borderBottomRightRadius={isUser ? 'sm' : 'xl'}
      borderBottomLeftRadius={isUser ? 'xl' : 'sm'}
      bg={isUser ? 'fg' : 'bg.emphasized'}
      color={isUser ? 'bg' : 'fg'}
      borderWidth={message.isError ? 'hairline' : undefined}
      borderColor={message.isError ? 'border.error' : undefined}
      animationName='[slide-from-bottom, fade-in]'
      animationDuration='fast'
      animationTimingFunction='ease-out'
      _motionReduce={{ animationName: 'fade-in' }}
    >
      {message.text}
    </Box>
  )
}
