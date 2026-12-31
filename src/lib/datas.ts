export const FUSO = 'America/Sao_Paulo'
const fDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' })
const fHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' })
const fDataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' })
const fExtenso = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/** Dia do relatório (AAAA-MM-DD) no horário de Brasília, qualquer que seja o fuso do aparelho. */
export const diaDe = (quando: string | number | Date) => fDia.format(new Date(quando))
export const hoje = () => diaDe(Date.now())
export const hora = (iso: string) => fHora.format(new Date(iso))
export const dataHora = (iso: string | number) => fDataHora.format(new Date(iso))
export const dataBR = (dia: string) => dia.split('-').reverse().join('/')
export const porExtenso = (dia: string) => fExtenso.format(new Date(dia + 'T00:00:00Z'))
export const somarDias = (dia: string, n: number) => {
  const d = new Date(dia + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
