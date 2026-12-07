'use client'
import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useProyectos } from '@/context/ProyectosContext'
import { importarCargas } from '@/services/tableros'
import {
  COLUMNAS, ETIQUETA, formatearValor, leerFilas, previsualizar,
  type CircuitoActual, type FilaLeida,
} from '@/utils/importarCargas'
import { descargarPlantilla, leerExcel } from './excelCargas'

// Importar cargas desde un Excel a un tablero existente. Las reglas (tag, celdas vacías,
// qué se elimina, dónde entran las nuevas) están en utils/importarCargas.ts y se repiten
// en el back, que es el que aplica.

const campo: React.CSSProperties = {
  padding: '5px 10px', background: 'var(--clr-surface-tonal-a10)',
  border: '1px solid var(--clr-surface-tonal-a20)', borderRadius: 6,
  color: 'var(--clr-font-a0)', fontSize: 13, outline: 'none',
}
const COLOR = {
  agregar:  'var(--clr-success-a20)',
  cambiar:  'var(--clr-warning-a10)',
  eliminar: 'var(--clr-danger-a10)',
  neutro:   'var(--clr-surface-tonal-a40)',
}

// Al importar se recarga el proyecto y LoadingGate desmonta la página: el resultado
// se guarda acá para mostrarlo cuando vuelve.
let resultadoGuardado: { tablero: string; creados: number; actualizados: number; borrados: number } | null = null

function Seccion({ titulo, color, n, children }: { titulo: string; color: string; n: number; children: React.ReactNode }) {
  if (n === 0) return null
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--clr-font-a0)' }}>{titulo}</span>
        <span style={{ fontSize: 12, color: COLOR.neutro }}>{n}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>{children}</div>
    </div>
  )
}

const celdaIzq: React.CSSProperties = { textAlign: 'left' }

export default function ImportarCargas() {
  const { tableros, tableroSeleccionadoId, recargar } = useProyectos()
  const candidatos = useMemo(() => tableros.filter(t => t.categoria !== 'CONTROL' && t.categoria !== 'DATOS'), [tableros])
  const [tableroId, setTableroId] = useState<number | null>(() =>
    candidatos.some(t => t.id === tableroSeleccionadoId) ? tableroSeleccionadoId : candidatos[0]?.id ?? null)
  const tablero = candidatos.find(t => t.id === tableroId) ?? null

  const [archivo, setArchivo] = useState<string | null>(null)
  const [leidas, setLeidas] = useState<FilaLeida[]>([])
  const [errores, setErrores] = useState<string[]>([])
  const [ignoradas, setIgnoradas] = useState<string[]>([])
  const [eliminarFaltantes, setEliminarFaltantes] = useState(false)
  const [estado, setEstado] = useState<'idle' | 'leyendo' | 'importando'>('idle')
  const [errorImportar, setErrorImportar] = useState<string | null>(null)
  const [resultado] = useState(() => { const r = resultadoGuardado; resultadoGuardado = null; return r })
  const fileRef = useRef<HTMLInputElement>(null)

  const actuales = useMemo(() => (tablero?.circuitos ?? []) as unknown as CircuitoActual[], [tablero])
  const prev = useMemo(() => archivo ? previsualizar(actuales, leidas, eliminarFaltantes) : null, [archivo, actuales, leidas, eliminarFaltantes])
  const hayCambios = !!prev && (prev.agregar.length + prev.cambiar.length + prev.eliminar.length) > 0

  const cargarArchivo = async (file: File) => {
    setEstado('leyendo'); setErrorImportar(null)
    try {
      const { encabezados, filas } = await leerExcel(file)
      const r = leerFilas(encabezados, filas)
      setLeidas(r.filas); setErrores(r.errores); setIgnoradas(r.ignoradas); setArchivo(file.name)
    } catch (e) {
      console.error(e)
      setLeidas([]); setIgnoradas([]); setArchivo(file.name)
      setErrores(['No se pudo leer el archivo. Tiene que ser un Excel .xlsx (si es .xls o .csv, guardalo como .xlsx).'])
    } finally { setEstado('idle') }
  }

  const quitarArchivo = () => { setArchivo(null); setLeidas([]); setErrores([]); setIgnoradas([]); setErrorImportar(null) }

  const importar = async () => {
    if (!tablero || !prev || errores.length || !hayCambios || estado !== 'idle') return
    setEstado('importando'); setErrorImportar(null)
    try {
      const r = await importarCargas(tablero.id, prev.enviar, eliminarFaltantes)
      // El back cuenta como actualizadas todas las filas cuyo tag ya existía; acá se
      // informan solo las que cambiaban algo, como en la previsualización.
      resultadoGuardado = { tablero: tablero.tag, creados: r.creados, actualizados: prev.cambiar.length, borrados: r.borrados }
      recargar()
    } catch (e) {
      setErrorImportar(e instanceof Error ? e.message : 'No se pudo importar')
      setEstado('idle')
    }
  }

  const nombreTablero = (t: { tag: string; nombre: string | null }) => t.nombre ? `${t.tag} — ${t.nombre}` : t.tag

  return (
    <div>
      <p style={{ fontSize: 13, color: COLOR.neutro, marginTop: 0, marginBottom: 16 }}>
        Cargá un Excel con una carga por fila. Si el tag del circuito ya existe en el tablero, se reemplazan los valores
        de las celdas con datos (una celda vacía no cambia nada); si no existe, se crea. Los tableros no se crean acá:
        se elige uno existente.
      </p>

      {resultado && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 7, border: `1px solid ${COLOR.agregar}`, fontSize: 13, color: 'var(--clr-font-a0)', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ color: COLOR.agregar }}>✓ Importado en {resultado.tablero}:</span>
          <span>{resultado.creados} agregadas · {resultado.actualizados} actualizadas · {resultado.borrados} eliminadas</span>
          <Link href="/cargas" style={{ color: 'var(--clr-info-a10)', textDecoration: 'underline' }}>Ir a Cargas →</Link>
          <Link href="/proyectos" style={{ color: COLOR.neutro, textDecoration: 'underline', fontSize: 12 }}>Para deshacerlo: checkpoint &quot;Antes de importar cargas en {resultado.tablero}&quot; en Proyectos</Link>
        </div>
      )}

      {/* Tablero destino + plantilla */}
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end', padding: '16px 20px', background: 'var(--clr-surface-tonal-a10)', border: '1px solid var(--clr-surface-tonal-a20)', borderRadius: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 240 }}>
          <label style={{ fontSize: 12, fontWeight: 500, color: COLOR.neutro }}>Tablero destino</label>
          {candidatos.length === 0 ? (
            <span style={{ fontSize: 13, color: COLOR.cambiar }}>
              El proyecto no tiene tableros de potencia. Crealo en <Link href="/tableros" style={{ textDecoration: 'underline' }}>Tableros</Link>.
            </span>
          ) : (
            <select style={campo} value={tableroId ?? ''} onChange={e => setTableroId(Number(e.target.value))}>
              {candidatos.map(t => <option key={t.id} value={t.id}>{nombreTablero(t)}</option>)}
            </select>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={{ ...campo, cursor: 'pointer' }} onClick={() => descargarPlantilla('plantilla-cargas.xlsx')}>
            Descargar plantilla
          </button>
          {tablero && (
            <button style={{ ...campo, cursor: 'pointer' }} title="La plantilla con los circuitos que el tablero ya tiene, para editarla y volver a importarla"
              onClick={() => descargarPlantilla(`cargas-${tablero.tag}.xlsx`, actuales)}>
              Descargar cargas de {tablero.tag}
            </button>
          )}
        </div>
      </div>

      {/* Archivo */}
      <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {archivo ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: 'var(--clr-surface-tonal-a10)', border: '1px solid var(--clr-surface-tonal-a20)', borderRadius: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--clr-font-a20)' }}>{archivo}</span>
            <button onClick={quitarArchivo} title="Quitar archivo" style={{ background: 'none', border: 'none', cursor: 'pointer', color: COLOR.neutro, fontSize: 14, lineHeight: 1 }}>×</button>
          </div>
        ) : (
          <button disabled={!tablero || estado === 'leyendo'} onClick={() => fileRef.current?.click()}
            style={{ ...campo, cursor: tablero ? 'pointer' : 'default', opacity: tablero ? 1 : 0.5 }}>
            {estado === 'leyendo' ? 'Leyendo…' : 'Cargar Excel (.xlsx)'}
          </button>
        )}
        {archivo && <span style={{ fontSize: 12, color: COLOR.neutro }}>{leidas.length} fila{leidas.length !== 1 ? 's' : ''} leída{leidas.length !== 1 ? 's' : ''}</span>}
        <input ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }}
          onChange={e => { const f = e.target.files?.[0]; if (f) cargarArchivo(f); e.target.value = '' }} />
      </div>

      {ignoradas.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: COLOR.neutro }}>
          Columnas que no se importan: {ignoradas.join(', ')}
        </div>
      )}

      {errores.length > 0 && (
        <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 7, border: `1px solid ${COLOR.eliminar}`, fontSize: 12, color: 'var(--clr-font-a0)' }}>
          <div style={{ color: COLOR.eliminar, fontWeight: 600, marginBottom: 4 }}>Corregí el archivo para poder importar:</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {errores.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}
            {errores.length > 30 && <li>… y {errores.length - 30} más</li>}
          </ul>
        </div>
      )}

      {/* Previsualización */}
      {prev && tablero && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
            <span style={{ color: COLOR.agregar }}>+ {prev.agregar.length} se agregan</span>
            <span style={{ color: COLOR.cambiar }}>~ {prev.cambiar.length} cambian</span>
            <span style={{ color: COLOR.eliminar }}>− {prev.eliminar.length} se eliminan</span>
            <span style={{ color: COLOR.neutro }}>{prev.sinCambios.length} sin cambios</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', cursor: 'pointer', color: 'var(--clr-font-a0)' }}>
              <input type="checkbox" checked={eliminarFaltantes} onChange={e => setEliminarFaltantes(e.target.checked)} style={{ accentColor: 'var(--clr-primary-a0)' }} />
              Eliminar del tablero los circuitos que no están en el archivo
            </label>
          </div>

          <Seccion titulo="Se agregan" color={COLOR.agregar} n={prev.agregar.length}>
            <table className="datatable" style={{ fontSize: 12, width: '100%' }}>
              <thead><tr>
                <th style={celdaIzq}>Fila</th>
                {COLUMNAS.map(c => <th key={c.campo} style={celdaIzq}>{c.header}</th>)}
              </tr></thead>
              <tbody>
                {prev.agregar.map(a => (
                  <tr key={a.filaExcel}>
                    <td style={{ ...celdaIzq, color: COLOR.neutro }}>{a.filaExcel}</td>
                    {COLUMNAS.map(c => <td key={c.campo} style={{ ...celdaIzq, color: c.campo === 'circuito' ? COLOR.agregar : undefined }}>{formatearValor(c.campo, a.fila[c.campo])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: COLOR.neutro, marginTop: 4 }}>
              Las cargas nuevas entran encima de la última acometida del tablero (una acometida nueva va al final).
            </div>
          </Seccion>

          <Seccion titulo="Cambian" color={COLOR.cambiar} n={prev.cambiar.length}>
            <table className="datatable" style={{ fontSize: 12, width: '100%' }}>
              <thead><tr>
                <th style={celdaIzq}>Fila</th><th style={celdaIzq}>Circuito</th><th style={celdaIzq}>Dato</th>
                <th style={celdaIzq}>Antes</th><th style={celdaIzq}>Después</th>
              </tr></thead>
              <tbody>
                {prev.cambiar.flatMap(({ fila, actual, cambios }) => cambios.map((c, i) => (
                  <tr key={`${actual.id}-${c.campo}`}>
                    <td style={{ ...celdaIzq, color: COLOR.neutro }}>{i === 0 ? fila.filaExcel : ''}</td>
                    <td style={celdaIzq}>{i === 0 ? actual.circuito : ''}</td>
                    <td style={celdaIzq}>{ETIQUETA[c.campo]}</td>
                    <td style={{ ...celdaIzq, color: COLOR.neutro, textDecoration: 'line-through' }}>{formatearValor(c.campo, c.antes)}</td>
                    <td style={{ ...celdaIzq, color: COLOR.cambiar }}>{formatearValor(c.campo, c.despues)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </Seccion>

          <Seccion titulo="Se eliminan" color={COLOR.eliminar} n={prev.eliminar.length}>
            <table className="datatable" style={{ fontSize: 12, width: '100%' }}>
              <thead><tr>
                <th style={celdaIzq}>Circuito</th><th style={celdaIzq}>Descripción</th><th style={celdaIzq}>Tipo</th><th style={celdaIzq}>P inst. (kW)</th>
              </tr></thead>
              <tbody>
                {prev.eliminar.map(c => (
                  <tr key={c.id}>
                    <td style={{ ...celdaIzq, color: COLOR.eliminar }}>{c.circuito}</td>
                    <td style={celdaIzq}>{formatearValor('descripcion', c.descripcion)}</td>
                    <td style={celdaIzq}>{formatearValor('tipo', c.tipo)}</td>
                    <td style={celdaIzq}>{formatearValor('potencia', c.potencia)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: COLOR.neutro, marginTop: 4 }}>
              Se van con su formación, protección, ruteo y circuitos auxiliares (retornos, ramales).
            </div>
          </Seccion>

          {prev.conservar.length > 0 && (
            <div style={{ marginTop: 14, fontSize: 12, color: COLOR.neutro }}>
              No están en el archivo y se conservan sin cambios: {prev.conservar.map(c => c.circuito).join(', ')}
              {eliminarFaltantes && ' (acometidas y alimentadores vinculados a otro tablero no se eliminan)'}.
            </div>
          )}
        </div>
      )}

      {/* Importar */}
      {archivo && (
        <div style={{ marginTop: 28, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <button onClick={importar} disabled={!hayCambios || errores.length > 0 || estado !== 'idle'}
            style={{
              padding: '9px 24px', borderRadius: 7, border: '1px solid var(--clr-primary-a0)',
              background: estado === 'importando' ? 'transparent' : 'var(--clr-primary-a0)',
              color: 'var(--clr-font-a0)', fontSize: 14, fontWeight: 500,
              cursor: hayCambios && !errores.length && estado === 'idle' ? 'pointer' : 'default',
              opacity: hayCambios && !errores.length ? 1 : 0.4,
            }}>
            {estado === 'importando' ? 'Importando…' : errores.length ? 'Hay errores en el archivo' : !hayCambios ? 'No hay cambios' : `Importar en ${tablero?.tag}`}
          </button>
          {hayCambios && !errores.length && (
            <span style={{ fontSize: 12, color: COLOR.neutro }}>Antes de importar se guarda un checkpoint automático del proyecto.</span>
          )}
          {errorImportar && <span style={{ fontSize: 12, color: COLOR.eliminar, whiteSpace: 'pre-line' }}>{errorImportar}</span>}
        </div>
      )}
    </div>
  )
}
