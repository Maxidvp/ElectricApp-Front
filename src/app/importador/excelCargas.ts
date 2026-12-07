// Lectura y escritura del Excel de cargas. exceljs se carga recién cuando se usa (pesa
// bastante y solo lo necesita el importador).
import { COLUMNAS, FASES, METODOS_INSTALACION, TENSIONES, campoDeHeader, formatearValor, type CircuitoActual } from '@/utils/importarCargas'
import { TIPOS_CIRCUITO } from '@/app/cargas/types'

const FILAS_CON_LISTA = 500

// Plantilla con la cabecera, listas desplegables en las columnas con valores fijos y una
// hoja de instrucciones. Con `circuitos`, sale cargada con los del tablero (para editar
// y volver a importar).
export async function descargarPlantilla(nombreArchivo: string, circuitos: CircuitoActual[] = []) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Cargas', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = COLUMNAS.map(c => ({ header: c.header, key: c.campo, width: c.ancho }))
  const cab = ws.getRow(1)
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } }
  cab.alignment = { vertical: 'middle', horizontal: 'center' }
  COLUMNAS.forEach((c, i) => { cab.getCell(i + 1).note = c.nota })

  for (const c of circuitos.filter(x => !x.role)) {
    ws.addRow(Object.fromEntries(COLUMNAS.map(col => {
      const v = col.campo === 'circuito' ? c.circuito : c[col.campo]
      if (v === null || v === undefined) return [col.campo, null]
      return [col.campo, col.campo === 'metodo_instalacion' ? formatearValor(col.campo, v) : v]
    })))
  }

  const listas: Partial<Record<string, readonly string[]>> = {
    tipo: TIPOS_CIRCUITO,
    tipo_tension: TENSIONES.map(t => t.value),
    fase: FASES,
    metodo_instalacion: METODOS_INSTALACION.map(m => m.label),
  }
  COLUMNAS.forEach((c, i) => {
    const lista = listas[c.campo]
    if (!lista) return
    for (let r = 2; r <= FILAS_CON_LISTA; r++)
      ws.getCell(r, i + 1).dataValidation = {
        type: 'list', allowBlank: true, formulae: [`"${lista.join(',')}"`],
        showErrorMessage: true, errorTitle: 'Valor no válido', error: `Usá uno de: ${lista.join(', ')}`,
      }
  })

  const inst = wb.addWorksheet('Instrucciones')
  inst.columns = [{ header: 'Columna', key: 'col', width: 24 }, { header: 'Qué va', key: 'nota', width: 100 }]
  inst.getRow(1).font = { bold: true }
  COLUMNAS.forEach(c => inst.addRow({ col: c.header, nota: c.nota }))
  inst.addRow({})
  for (const t of [
    'Las cargas van en la hoja "Cargas", una por fila, a partir de la fila 2.',
    'Si el tag de Circuito ya existe en el tablero elegido, se reemplazan los valores de las celdas que tengan algo; una celda vacía no cambia lo que ya está cargado.',
    'Los circuitos del tablero que no estén en el archivo se pueden eliminar al importar (se ve antes en la previsualización). Las acometidas y los alimentadores vinculados a otro tablero nunca se eliminan.',
    'Las cargas nuevas se agregan encima de la última acometida del tablero.',
    'Antes de importar se guarda un checkpoint automático del proyecto.',
  ]) inst.addRow({ col: '', nota: t }).getCell(2).alignment = { wrapText: true }

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url; a.download = nombreArchivo
  a.click()
  URL.revokeObjectURL(url)
}

// Valor "plano" de una celda de exceljs (texto enriquecido, fórmula, hipervínculo…).
function valorPlano(v: unknown): unknown {
  if (v === null || v === undefined) return null
  if (typeof v !== 'object') return v
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const o = v as Record<string, unknown>
  if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map(t => t.text).join('')
  if ('result' in o) return valorPlano(o.result)
  if ('text' in o) return valorPlano(o.text)
  if ('error' in o) return null
  return String(v)
}

// Lee la hoja "Cargas" (o la primera). La fila de encabezados es la primera de las 10
// iniciales que tenga una columna "Circuito".
export async function leerExcel(file: File): Promise<{ encabezados: unknown[]; filas: { numero: number; celdas: unknown[] }[] }> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.getWorksheet('Cargas') ?? wb.worksheets[0]
  if (!ws) return { encabezados: [], filas: [] }

  const celdasDe = (n: number) => {
    const row = ws.getRow(n)
    const out: unknown[] = []
    for (let c = 1; c <= Math.max(row.cellCount, ws.columnCount); c++) out.push(valorPlano(row.getCell(c).value))
    return out
  }
  let filaCab = 1
  for (let n = 1; n <= Math.min(10, ws.rowCount); n++) {
    if (celdasDe(n).some(v => v != null && campoDeHeader(String(v)) === 'circuito')) { filaCab = n; break }
  }
  const filas: { numero: number; celdas: unknown[] }[] = []
  for (let n = filaCab + 1; n <= ws.rowCount; n++) filas.push({ numero: n, celdas: celdasDe(n) })
  return { encabezados: celdasDe(filaCab), filas }
}
