import { banco } from './banco'

const MAIOR_LADO = 1280, QUALIDADE = 0.74

/** Reduz a foto e regrava em JPEG. Regravar também elimina GPS e outros metadados (LGPD). */
export async function prepararFoto(arquivo: File) {
  let img: ImageBitmap
  try { img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }) }
  catch { throw new Error(`Não foi possível ler "${arquivo.name}". Use uma foto JPEG ou PNG.`) }
  const k = Math.min(1, MAIOR_LADO / Math.max(img.width, img.height))
  const largura = Math.round(img.width * k), altura = Math.round(img.height * k)
  const c = document.createElement('canvas')
  c.width = largura; c.height = altura
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, largura, altura)
  ctx.drawImage(img, 0, 0, largura, altura)
  img.close()
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', QUALIDADE))
  c.width = 0
  if (!blob) throw new Error('Não foi possível processar a foto.')
  const dados = await blob.arrayBuffer()
  const id = crypto.randomUUID()
  // Vai para o disco na hora: se o celular fechar o app ao abrir a câmera, nada se perde.
  try { await (await banco).put('arquivos', { id, dados, em: Date.now() }) }
  catch { throw new Error('Sem espaço no aparelho para guardar a foto. Libere espaço e tente de novo.') }
  return { id, bytes: dados.byteLength, largura, altura }
}
