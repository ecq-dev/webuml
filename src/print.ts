import { renderImage } from './exportImage'

const SHEET = 'print-sheet'

const dataUrlOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

// Prints the open diagram: the picture of the PNG export in the light colours on a transparent background (the paper is white,
// whatever the screen's theme). The picture is put on a sheet that only exists in print (index.css hides the app then) and the
// page itself is printed: printing from a hidden frame made iPad Safari warn and show a blank preview.
// The sheet stays after printing (it is hidden on screen) and is replaced by the next print.
export async function printDiagram(): Promise<void> {
  const url = await dataUrlOf(await renderImage('png', { scale: 2, transparent: true, light: true }))
  const img = new Image()
  img.src = url
  await img.decode()
  const landscape = img.naturalWidth >= img.naturalHeight

  document.getElementById(SHEET)?.remove()
  const sheet = document.createElement('div')
  sheet.id = SHEET
  const style = document.createElement('style')
  style.textContent = `@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:10mm}`
  img.style.maxHeight = landscape ? '186mm' : '266mm'
  sheet.append(style, img)
  document.body.appendChild(sheet)
  window.print()
}
