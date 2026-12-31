import type { jsPDF as TipoPDF } from 'jspdf'
import { dataBR, dataHora, hora, porExtenso } from './datas'
import type { AtividadeComFotos, Config, Foto } from './tipos'

type Carregar = (f: Foto) => Promise<Blob>
const AZUL: [number, number, number] = [15, 61, 117], CINZA: [number, number, number] = [90, 102, 117], PRETO: [number, number, number] = [28, 37, 48]
// As fontes padrão do PDF não têm emoji nem alguns símbolos; troca por equivalentes legíveis.
const limpo = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/•/g, '-').replace(/[^\n\x20-\xff]/g, '')

export async function gerarPDF(dia: string, lista: AtividadeComFotos[], cfg: Config, carregar: Carregar): Promise<{ blob: Blob; faltando: number }> {
  const { jsPDF } = await import('jspdf')
  const d: TipoPDF = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const M = 14, L = 210 - 2 * M, FIM = 280
  let y = M, faltando = 0
  const texto = (s: string, x: number, larg: number, tam: number, cor = PRETO, negrito = false) => {
    d.setFont('helvetica', negrito ? 'bold' : 'normal').setFontSize(tam).setTextColor(...cor)
    const alt = tam * 0.45
    for (const l of d.splitTextToSize(limpo(s), larg) as string[]) {
      if (y + alt > FIM) { d.addPage(); y = M + 4 }
      d.setFont('helvetica', negrito ? 'bold' : 'normal').setFontSize(tam).setTextColor(...cor)
      d.text(l, x, y + alt * 0.75); y += alt
    }
  }
  const cabe = (h: number) => { if (y + h > FIM) { d.addPage(); y = M + 4 } }

  d.setFillColor(...AZUL).rect(0, 0, 210, 34, 'F')
  y = 9; texto(cfg.instituicao, M, L, 15, [255, 255, 255], true)
  y += 1; texto(cfg.departamento, M, L, 10.5, [214, 228, 245])
  y += 1.5; texto(`Relatório fotográfico diário - ${porExtenso(dia)}`, M, L, 10.5, [255, 255, 255], true)
  y = 41
  const ordens = new Set(lista.map((a) => a.numero_os)).size
  const nf = lista.reduce((n, a) => n + a.fotos.filter((f) => !f.removida_em).length, 0)
  texto(`${lista.length} registro(s)   |   ${ordens} ordem(ns) de serviço   |   ${new Set(lista.map((a) => a.colaborador_id ?? a.colaborador_nome)).size} colaborador(es)   |   ${nf} foto(s)`, M, L, 10, CINZA, true)
  y += 4
  if (!lista.length) texto('Nenhuma atividade registrada nesta data.', M, L, 11)

  for (const a of lista) {
    cabe(38)
    d.setFillColor(232, 240, 250).rect(M, y, L, 8, 'F')
    const y0 = y
    d.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...AZUL).text(limpo(`OS ${a.numero_os}`), M + 3, y0 + 5.5)
    d.setFontSize(9.5).setTextColor(...PRETO).text(limpo(`${hora(a.executado_em)}   |   ${a.situacao}`), M + L - 3, y0 + 5.5, { align: 'right' })
    y = y0 + 10
    texto(`Colaborador: ${a.colaborador_nome}     Disciplina: ${a.disciplina}`, M + 3, L - 6, 9.5, CINZA)
    texto(`Setor: ${a.setor}     Local: ${a.local}`, M + 3, L - 6, 9.5, CINZA)
    y += 1.5; texto(a.descricao, M + 3, L - 6, 10)
    if (a.observacoes) { y += 1; texto(`Observações: ${a.observacoes}`, M + 3, L - 6, 9.5, CINZA) }
    y += 2.5
    const fotos = a.fotos.filter((f) => !f.removida_em)
    const larg = (L - 6 - 8) / 3, alt = 46
    for (let i = 0; i < fotos.length; i += 3) {
      cabe(alt + 6)
      const linha = fotos.slice(i, i + 3)
      for (const [j, f] of linha.entries()) {
        const x = M + 3 + j * (larg + 4)
        d.setFillColor(243, 245, 248).rect(x, y, larg, alt, 'F')
        try {
          const bytes = new Uint8Array(await (await carregar(f)).arrayBuffer())
          const k = Math.min(larg / f.largura, alt / f.altura), w = f.largura * k, h = f.altura * k
          d.addImage(bytes, 'JPEG', x + (larg - w) / 2, y + (alt - h) / 2, w, h, f.id, 'NONE')
        } catch {
          faltando++
          d.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...CINZA).text('Foto indisponível', x + larg / 2, y + alt / 2, { align: 'center' })
        }
        d.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...AZUL).text(f.momento, x, y + alt + 3.5)
      }
      y += alt + 7
    }
    y += 3
  }
  if (cfg.observacao_relatorio) { cabe(10); y += 2; texto(cfg.observacao_relatorio, M, L, 9, CINZA) }
  const n = d.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    d.setPage(i); d.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...CINZA)
    d.text(limpo(`${cfg.instituicao} | Relatório de ${dataBR(dia)} | Gerado em ${dataHora(Date.now())}`), M, 290)
    d.text(`Página ${i} de ${n}`, 210 - M, 290, { align: 'right' })
  }
  return { blob: d.output('blob'), faltando }
}

export function baixarArquivo(blob: Blob, nome: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = nome
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
