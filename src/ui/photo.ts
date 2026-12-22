import { isPhoto, MAX_PHOTO } from '../data'

const SIZE = 256

/** Crops the middle square of a picture, shrinks it to 256 px and saves it as a small JPEG, all on the device. */
export async function shrinkPhoto(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file) // turns phone photos the right way up
  const side = Math.min(picture.width, picture.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE) // JPEG has no see-through parts: white, not black
  g.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  picture.close()
  for (const quality of [.82, .7, .55, .4]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= MAX_PHOTO && isPhoto(url)) return url
  }
  throw new Error('photo too big')
}
