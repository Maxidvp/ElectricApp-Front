// Importar cargas de un Excel a un tablero (/importador → Cargas). Funciones puras:
// la lectura del .xlsx (exceljs) vive en app/importador/excelCargas.ts, acá llegan
// las celdas ya leídas. El back (Back/src/lib/importarCargas.ts) vuelve a validar y
// aplica con las mismas reglas:
//  - el circuito se identifica por su tag, sin distinguir mayúsculas;
//  - una celda vacía no cambia el dato existente;
//  - con "eliminar faltantes" se borran los circuitos que no están en el archivo, salvo
//    acometidas y alimentadores vinculados a otro tablero, que se conservan.
import { TIPOS_CIRCUITO } from '@/app/cargas/types'

export type CampoCarga =
  | 'circuito' | 'descripcion' | 'tipo' | 'tipo_tension' | 'fase' | 'cantidad_puntos'
  | 'potencia_unitaria' | 'potencia' | 'factor_simultaneidad' | 'FP' | 'Largo' | 'metodo_instalacion'

export const METODOS_INSTALACION = [
  { value: 'bandeja_perf', label: 'Bandeja perforada' },
  { value: 'bandeja_esc',  label: 'Escalera porta cond.' },
  { value: 'conduit_emb',  label: 'Conduit embutido' },
  { value: 'conduit_sup',  label: 'Conduit superficial' },
  { value: 'enterrado',    label: 'Ducto enterrado' },
  { value: 'aire_libre',   label: 'Al aire libre' },
] as const

export const TENSIONES = [
  { value: 'mono', label: 'mono' },
  { value: 'bi',   label: 'bi' },
  { value: 'tri',  label: 'tri' },
] as const

export const FASES = ['R', 'S', 'T', 'RS', 'ST', 'TR', 'RST'] as const

// Columnas de la plantilla, en orden. `alias`: otros encabezados aceptados al leer.
export const COLUMNAS: { campo: CampoCarga; header: string; ancho: number; nota: string; alias?: string[] }[] = [
  { campo: 'circuito',             header: 'Circuito',              ancho: 14, nota: 'Obligatorio. Tag del circuito: si ya existe en el tablero se actualiza, si no se crea.', alias: ['tag'] },
  { campo: 'descripcion',          header: 'Descripción',           ancho: 36, nota: 'Texto libre.' },
  { campo: 'tipo',                 header: 'Tipo',                  ancho: 13, nota: TIPOS_CIRCUITO.join(', ') + '.' },
  { campo: 'tipo_tension',         header: 'Tensión',               ancho: 9,  nota: 'mono, bi o tri (también monofásica, bifásica, trifásica).', alias: ['tipo tension'] },
  { campo: 'fase',                 header: 'Fase',                  ancho: 7,  nota: 'R, S, T, RS, ST, TR o RST (también L1/L2/L3, A/B/C, U/V/W). En trifásicos puede quedar vacía.' },
  { campo: 'cantidad_puntos',      header: 'Cant.',                 ancho: 7,  nota: 'Cantidad de bocas o tomas (entero).', alias: ['cantidad', 'cantidad de puntos', 'bocas'] },
  { campo: 'potencia_unitaria',    header: 'P unit. (W)',           ancho: 11, nota: 'Potencia de una boca o toma, en W.', alias: ['potencia unitaria', 'p unit'] },
  { campo: 'potencia',             header: 'P inst. (kW)',          ancho: 12, nota: 'Potencia instalada total, en kW (acepta "5 hp"). Si queda vacía y hay Cant. y P unit., se completa con Cant. × P unit.', alias: ['potencia', 'potencia instalada', 'p inst', 'p inst kw'] },
  { campo: 'factor_simultaneidad', header: 'Fs',                    ancho: 6,  nota: 'Factor de simultaneidad, entre 0 y 1.', alias: ['factor de simultaneidad'] },
  { campo: 'FP',                   header: 'FP',                    ancho: 6,  nota: 'Factor de potencia, entre 0 y 1.', alias: ['cos phi', 'cosphi', 'factor de potencia'] },
  { campo: 'Largo',                header: 'Largo (m)',             ancho: 10, nota: 'Largo del circuito en metros.', alias: ['largo'] },
  { campo: 'metodo_instalacion',   header: 'Método de instalación', ancho: 22, nota: METODOS_INSTALACION.map(m => m.label).join(', ') + '.', alias: ['metodo'] },
]

export const ETIQUETA: Record<CampoCarga, string> = Object.fromEntries(COLUMNAS.map(c => [c.campo, c.header])) as Record<CampoCarga, string>

export type FilaCarga = Partial<Record<Exclude<CampoCarga, 'circuito'>, string | number>> & { circuito: string }
export type FilaLeida = { fila: FilaCarga; filaExcel: number }

// "P unit. (W)" → "punitw". Sin tildes, mayúsculas ni signos.
export const normalizarTexto = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

const CAMPO_DE_HEADER = new Map<string, CampoCarga>()
for (const c of COLUMNAS) for (const h of [c.header, c.campo, ...(c.alias ?? [])]) CAMPO_DE_HEADER.set(normalizarTexto(h), c.campo)

export function campoDeHeader(h: string): CampoCarga | null {
  return CAMPO_DE_HEADER.get(normalizarTexto(h)) ?? null
}

// ── Normalización de cada celda ────────────────────────────────────────────────
// Devuelve el valor en el formato del back, o un error legible.
type Res = { valor: string | number } | { error: string }

function numero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).trim().replace(',', '.')
  if (!s || isNaN(Number(s))) return null
  return Number(s)
}

const TENSION_ALIAS: Record<string, string> = {
  mono: 'mono', monofasica: 'mono', monofasico: 'mono', '1f': 'mono', '1': 'mono',
  bi: 'bi', bifasica: 'bi', bifasico: 'bi', '2f': 'bi', '2': 'bi',
  tri: 'tri', trifasica: 'tri', trifasico: 'tri', '3f': 'tri', '3': 'tri',
}

const FASE_LETRA: Record<string, string> = { R: 'R', S: 'S', T: 'T', A: 'R', B: 'S', C: 'T', U: 'R', V: 'S', W: 'T' }
const FASE_CANONICA: Record<string, string> = { R: 'R', S: 'S', T: 'T', RS: 'RS', ST: 'ST', RT: 'TR', RST: 'RST' }

export function normalizarCelda(campo: CampoCarga, v: unknown): Res | null {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const s = String(v).trim()
  switch (campo) {
    case 'circuito':
    case 'descripcion':
      return { valor: s }
    case 'tipo': {
      const t = s.toUpperCase()
      return (TIPOS_CIRCUITO as readonly string[]).includes(t) ? { valor: t } : { error: `tipo "${s}" no es válido (${TIPOS_CIRCUITO.join(', ')})` }
    }
    case 'tipo_tension': {
      const t = TENSION_ALIAS[normalizarTexto(s)]
      return t ? { valor: t } : { error: `tensión "${s}" no es válida (mono, bi, tri)` }
    }
    case 'fase': {
      const letras = s.toUpperCase().replace(/L1/g, 'R').replace(/L2/g, 'S').replace(/L3/g, 'T').replace(/[^A-Z]/g, '')
      const mapeadas = [...letras].map(l => FASE_LETRA[l])
      if (mapeadas.some(l => !l)) return { error: `fase "${s}" no es válida` }
      const clave = ['R', 'S', 'T'].filter(l => mapeadas.includes(l)).join('')
      const f = mapeadas.length === clave.length ? FASE_CANONICA[clave] : undefined
      return f ? { valor: f } : { error: `fase "${s}" no es válida` }
    }
    case 'metodo_instalacion': {
      const n = normalizarTexto(s)
      const m = METODOS_INSTALACION.find(x => normalizarTexto(x.value) === n || normalizarTexto(x.label) === n)
      return m ? { valor: m.value } : { error: `método de instalación "${s}" no es válido (${METODOS_INSTALACION.map(x => x.label).join(', ')})` }
    }
    case 'potencia': {
      const hp = /hp$/i.test(s)
      const n = numero(hp ? s.replace(/hp$/i, '') : v)
      if (n === null || n < 0) return { error: `la potencia instalada "${s}" tiene que ser un número ≥ 0` }
      return { valor: hp ? n * 0.7457 : n }
    }
    case 'cantidad_puntos': {
      const n = numero(v)
      return n !== null && n >= 0 && Number.isInteger(n) ? { valor: n } : { error: `la cantidad "${s}" tiene que ser un entero ≥ 0` }
    }
    case 'potencia_unitaria':
    case 'Largo': {
      const n = numero(v)
      return n !== null && n >= 0 ? { valor: n } : { error: `${ETIQUETA[campo]} "${s}" tiene que ser un número ≥ 0` }
    }
    case 'factor_simultaneidad':
    case 'FP': {
      const n = numero(v)
      return n !== null && n > 0 && n <= 1 ? { valor: n } : { error: `${ETIQUETA[campo]} "${s}" tiene que estar entre 0 y 1` }
    }
  }
}

// Filas leídas de la planilla: `encabezados` es la fila de títulos, `filas` cada fila de
// datos con su número en el Excel. Las filas totalmente vacías se saltean.
export function leerFilas(encabezados: unknown[], filas: { numero: number; celdas: unknown[] }[]) {
  const errores: string[] = []
  const columnas = encabezados.map(h => (h == null ? null : campoDeHeader(String(h))))
  const ignoradas = encabezados.filter((h, i) => h != null && String(h).trim() && !columnas[i]).map(String)
  if (!columnas.includes('circuito')) return { filas: [] as FilaLeida[], errores: ['No se encontró la columna "Circuito" en la fila de encabezados'], ignoradas }

  const salida: FilaLeida[] = []
  const vistos = new Map<string, number>()
  for (const { numero: n, celdas } of filas) {
    if (celdas.every(c => c == null || String(c).trim() === '')) continue
    const fila: Partial<FilaCarga> = {}
    let ok = true
    columnas.forEach((campo, i) => {
      if (!campo) return
      const r = normalizarCelda(campo, celdas[i])
      if (!r) return
      if ('error' in r) { errores.push(`Fila ${n}: ${r.error}`); ok = false; return }
      ;(fila as Record<string, unknown>)[campo] = r.valor
    })
    if (!fila.circuito) { errores.push(`Fila ${n}: falta el circuito (tag)`); continue }
    const k = fila.circuito.toLowerCase()
    if (vistos.has(k)) { errores.push(`Fila ${n}: el circuito "${fila.circuito}" está repetido (fila ${vistos.get(k)})`); continue }
    vistos.set(k, n)
    if (ok) salida.push({ fila: fila as FilaCarga, filaExcel: n })
  }
  return { filas: salida, errores, ignoradas }
}

// ── Previsualización ───────────────────────────────────────────────────────────

export type CircuitoActual = {
  id: number
  circuito: string
  role?: string | null
  es_acometida: boolean
  tablero_destino_id: number | null
} & Partial<Record<Exclude<CampoCarga, 'circuito'>, string | number | null>>

export type Cambio = { campo: CampoCarga; antes: string | number | null; despues: string | number }

export type Previsualizacion = {
  agregar: FilaLeida[]
  cambiar: { fila: FilaLeida; actual: CircuitoActual; cambios: Cambio[] }[]
  sinCambios: FilaLeida[]
  eliminar: CircuitoActual[]
  // No están en el archivo pero no se borran (acometidas, alimentadores vinculados) o
  // se mantienen porque no se pidió eliminar.
  conservar: CircuitoActual[]
  // Filas tal como se mandan al back (con la P inst. completada).
  enviar: FilaCarga[]
}

const CAMPOS_DATO = COLUMNAS.map(c => c.campo).filter(c => c !== 'circuito') as Exclude<CampoCarga, 'circuito'>[]
const esAcometida = (c: CircuitoActual) => c.es_acometida || c.tipo === 'ACOMETIDA'

const iguales = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b

export function previsualizar(actuales: CircuitoActual[], leidas: FilaLeida[], eliminarFaltantes: boolean): Previsualizacion {
  const principales = actuales.filter(c => !c.role)
  const porTag = new Map(principales.map(c => [c.circuito.trim().toLowerCase(), c]))
  const enArchivo = new Set(leidas.map(l => l.fila.circuito.toLowerCase()))
  const p: Previsualizacion = { agregar: [], cambiar: [], sinCambios: [], eliminar: [], conservar: [], enviar: [] }

  for (const l of leidas) {
    const actual = porTag.get(l.fila.circuito.toLowerCase())
    const fila: FilaCarga = { ...l.fila }
    // Misma regla que en /cargas: P inst. vacía + Cant. y P unit. → Cant. × P unit.
    const cant = fila.cantidad_puntos ?? actual?.cantidad_puntos
    const pu = fila.potencia_unitaria ?? actual?.potencia_unitaria
    if (fila.potencia === undefined && (actual?.potencia ?? null) === null && typeof cant === 'number' && typeof pu === 'number')
      fila.potencia = cant * pu / 1000
    p.enviar.push(fila)
    const leida = { ...l, fila }
    if (!actual) { p.agregar.push(leida); continue }
    const cambios: Cambio[] = []
    if (actual.circuito !== fila.circuito) cambios.push({ campo: 'circuito', antes: actual.circuito, despues: fila.circuito })
    for (const campo of CAMPOS_DATO) {
      const v = fila[campo]
      if (v !== undefined && !iguales(v, actual[campo] ?? null)) cambios.push({ campo, antes: actual[campo] ?? null, despues: v })
    }
    if (cambios.length) p.cambiar.push({ fila: leida, actual, cambios })
    else p.sinCambios.push(leida)
  }
  for (const c of principales) {
    if (enArchivo.has(c.circuito.trim().toLowerCase())) continue
    if (eliminarFaltantes && !esAcometida(c) && c.tablero_destino_id == null) p.eliminar.push(c)
    else p.conservar.push(c)
  }
  return p
}

// Para mostrar un valor en la previsualización.
export function formatearValor(campo: CampoCarga, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—'
  if (campo === 'metodo_instalacion') return METODOS_INSTALACION.find(m => m.value === v)?.label ?? String(v)
  if (typeof v === 'number') return campo === 'potencia' ? String(Number(v.toFixed(4))) : String(Number(v.toFixed(6)))
  return v
}
