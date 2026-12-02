import { useEffect } from 'react'
import { atom, useRecoilValue, useSetRecoilState } from 'recoil'

const mobileState = atom<boolean | undefined>({
  key: 'mobile',
  default: undefined,
})

export function useTrackMobile() {
  const setMobile = useSetRecoilState(mobileState)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setMobile(media.matches)

    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [setMobile])
}

export function useMobile() {
  return useRecoilValue(mobileState)
}
