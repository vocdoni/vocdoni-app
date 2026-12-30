import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useFormContext, type UseFormReturn, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { useStoreImages } from '~queries/storage'
import { prepareOptionImage } from '~utils/images/prepare'
import type { Option, Process } from '../common'
import { createImageSlots, type ImageFiles } from './slots'

type OptionImages = ReturnType<typeof createOptionImages>
type MissingImage = ReturnType<OptionImages['firstMissing']>

const urlsOf = ({ questions }: Process) =>
  JSON.stringify(questions.map(({ options }) => options.map(({ image }) => [image?.default, image?.thumbnail])))

/** Ties the uploads to the form: where each image goes, which ones count, and when they have all ended. */
const createOptionImages = (form: UseFormReturn<Process>, send: ReturnType<typeof useStoreImages>) => {
  const slots = createImageSlots({
    prepare: prepareOptionImage,
    send,
    // By the slot, as the option may be in another place by now, or gone
    onStored: (slotId, image) =>
      form.getValues('questions').forEach(({ options }, questionIndex) =>
        options.forEach(({ imageSlot }, optionIndex) => {
          if (imageSlot !== slotId) return
          form.setValue(`questions.${questionIndex}.options.${optionIndex}.image`, image, { shouldDirty: true })
        })
      ),
  })

  /** Looks only where images get published: in the questions with extended information. */
  const findOption = (matches: (option: Option, status: ReturnType<typeof slots.get>['status']) => boolean) => {
    for (const [questionIndex, { extendedInfo, options }] of form.getValues('questions').entries()) {
      if (!extendedInfo) continue
      const optionIndex = options.findIndex((option) => matches(option, slots.get(option.imageSlot).status))
      if (optionIndex === -1) continue
      const { imageSlot, option } = options[optionIndex]
      return { questionIndex, optionIndex, slotId: imageSlot, title: option }
    }
  }

  const isUploading = () => !!findOption((_, status) => status === 'uploading')

  const subscribe = (listener: () => void) => {
    const unsubscribeSlots = slots.subscribe(listener)
    const unsubscribeForm = form.subscribe({ formState: { values: true }, callback: listener })
    return () => {
      unsubscribeSlots()
      unsubscribeForm()
    }
  }

  /** How to end each wait under way. */
  const waits = new Set<(settled: boolean) => void>()
  const stopWaiting = () => waits.forEach((end) => end(false))

  return {
    slots,
    subscribe,
    isUploading,

    /** True once nothing uploads, however it ended. False if the wait is stopped: whoever waits must not go on. */
    whenSettled: () =>
      new Promise<boolean>((resolve) => {
        const end = (settled: boolean) => {
          waits.delete(end)
          unsubscribe()
          resolve(settled)
        }
        const check = () => {
          if (!isUploading()) end(true)
        }
        const unsubscribe = subscribe(check)
        waits.add(end)
        check()
      }),

    stopWaiting,

    /** Drops every upload. To run before the form's values are replaced. */
    clear: () => {
      // First, or a wait would end well and go on with a form that is about to be emptied
      stopWaiting()
      slots.clear()
    },

    /** The first option left without an image because its upload failed. */
    firstMissing: () => findOption(({ image }, status) => status === 'failed' && !image),

    /** Whether an image has been stored since this copy of the form was made: the copy does not have it. */
    isOutdated: (copy: Process) => urlsOf(copy) !== urlsOf(form.getValues()),
  }
}

/** The images of the options, for as long as the wizard is open. `images` never changes. */
export const useOptionImages = (form: UseFormReturn<Process>) => {
  // The session's token and the organization can change after the first render
  const storeImages = useStoreImages()
  const latestStoreImages = useRef(storeImages)
  latestStoreImages.current = storeImages

  const [images] = useState(() => createOptionImages(form, (...args) => latestStoreImages.current(...args)))
  useEffect(() => images.clear, [images])

  const isUploading = useSyncExternalStore(images.subscribe, images.isUploading)
  return { images, isUploading }
}

const OptionImagesContext = createContext<OptionImages | null>(null)
export const OptionImagesProvider = OptionImagesContext.Provider

/** The image of one option, and what can be done with it. */
export const useOptionImage = (questionIndex: number, optionIndex: number) => {
  const images = useContext(OptionImagesContext)
  if (!images) throw new Error('useOptionImage must be used within an OptionImagesProvider')
  const { slots } = images

  const { control, getValues, setValue } = useFormContext<Process>()
  const option = `questions.${questionIndex}.options.${optionIndex}` as const
  const image = useWatch({ control, name: `${option}.image` })
  const slotId = useWatch({ control, name: `${option}.imageSlot` })
  const slot = useSyncExternalStore(slots.subscribe, () => slots.get(slotId))

  /** The slot of the option, made with the first image it sends: a reopened draft has images and no slots. */
  const ensureSlot = () => {
    const current = getValues(`${option}.imageSlot`)
    if (current) return current
    // Random, as a copy of the form can outlive the wizard. `randomUUID` only exists over https
    const id = Math.random().toString(36).slice(2)
    setValue(`${option}.imageSlot`, id, { shouldDirty: true })
    return id
  }

  const pick = (file: File) => slots.pick(ensureSlot(), file)

  // A Publish that waits for another option's image must not open its dialog, nor save, behind the one that adjusts
  const beginAdjusting = images.stopWaiting

  const adjust = (files: ImageFiles) => slots.store(ensureSlot(), files)

  const retry = () => slots.retry(slotId)

  const remove = () => {
    setValue(`${option}.image`, undefined, { shouldDirty: true })
    if (slotId) slots.forget(slotId)
  }

  return { image, slot, slotId, pick, beginAdjusting, adjust, retry, remove }
}

/** The DOM id of a card's "Try again", which is how a blocked Publish finds it. */
export const retryButtonId = (slotId: string) => `retry-image-${slotId}`

/** Says which image keeps the vote from being published, and takes the user to its "Try again". */
export const useShowMissingImage = () => {
  const { t } = useTranslation()
  const toast = useToast()

  return ({ slotId, title }: MissingImage) => {
    toast.closeAll()
    toast({
      title: t('image_upload.publish_blocked.title', { defaultValue: "It can't be published yet" }),
      description: t('image_upload.publish_blocked.description', {
        defaultValue: 'The image for “{{option}}” was not uploaded. Try again or remove it.',
        option: title,
      }),
      type: 'error',
      duration: 8000,
      closable: true,
    })
    // After the render that shows the button: the upload may have failed right now
    setTimeout(() => {
      const button = document.getElementById(retryButtonId(slotId))
      button?.scrollIntoView?.({ block: 'center' })
      button?.focus({ preventScroll: true })
    })
  }
}
